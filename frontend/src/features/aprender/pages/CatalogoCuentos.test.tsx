import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogoCuentos } from '@/features/aprender/pages/CatalogoCuentos';
import { ROUTES } from '@/app/routes';
import { useAuthStore } from '@/shared/store/useAuthStore';

const { hablar } = vi.hoisted(() => ({ hablar: vi.fn() }));
vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => hablar, callar: vi.fn() }));
vi.mock('@/shared/audio/sonidos', () => ({ sonarToque: vi.fn() }));
vi.mock('@/features/tareas/useTareasPendientes', () => ({ useTareasPendientes: () => [] }));
// El catálogo solo usa useLiveQuery para leer el nivel
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => ({ id: 'n', codigo: 'A' }) }));

const fecha = (dia: number) => new Date(2026, 5, dia, 10).toISOString();
const juego = (dia: number, cuentoId: string) => ({ alumnoId: 'ana', tipo: 'actividad', cuentoId, aciertos: 5, total: 5, detalle: '', lugar: 'liceo', fecha: fecha(dia) });

const datos = vi.hoisted(() => ({ alumno: { id: 'ana', unidadesAbiertas: ['u1'] } as { id: string; unidadesAbiertas?: string[] }, registros: [] as unknown[] }));

vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  useAlumno: () => datos.alumno,
  // act-mesa es de la unidad 2 y viene primero en la lista; act-puma es de la unidad 1
  useCuentosDeNivel: () => [
    { id: 'act-mesa', titulo: 'Mesa', nivelId: 'n', estado: 'publicado', paginas: [] },
    { id: 'act-puma', titulo: 'Puma', nivelId: 'n', estado: 'publicado', paginas: [] },
  ],
  useProgresosDeAlumno: () => [],
  useRegistrosDeAlumno: () => datos.registros,
}));

const renderCatalogo = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.catalogo('n')]}>
      <Routes>
        <Route path={ROUTES.catalogo(':nivelId')} element={<CatalogoCuentos />} />
        <Route path={ROUTES.lectura(':nivelId', ':cuentoId')} element={<p>Lectura abierta</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe('CatalogoCuentos', () => {
  beforeEach(() => {
    hablar.mockClear();
    datos.alumno = { id: 'ana', unidadesAbiertas: ['u1'] };
    datos.registros = [];
    useAuthStore.setState({ activeStudentId: 'ana', role: 'estudiante', sessionType: 'casa', supervision: false });
  });

  it('ordena por unidad: la unidad 1 va antes aunque venga después', async () => {
    renderCatalogo();
    const titulos = (await screen.findAllByRole('listitem')).filter((li) => li.textContent).map((li) => li.textContent);
    expect(titulos[0]).toContain('Puma');
    expect(titulos[1]).toContain('Mesa');
  });

  it('una unidad cerrada no navega y dice que llega pronto', async () => {
    renderCatalogo();

    await userEvent.click(await screen.findByRole('button', { name: 'Mesa: llega pronto' }));

    expect(hablar).toHaveBeenCalledWith('Este cuento llega pronto.', 'pronto');
    expect(screen.queryByText('Lectura abierta')).not.toBeInTheDocument();
  });

  it('una unidad abierta navega al cuento', async () => {
    renderCatalogo();
    await userEvent.click(await screen.findByRole('button', { name: /^Puma/ }));
    expect(await screen.findByText('Lectura abierta')).toBeInTheDocument();
  });

  it('muestra las estrellas ganadas por dominio', async () => {
    datos.registros = [juego(1, 'act-puma'), juego(2, 'act-puma')];
    renderCatalogo();
    expect(await screen.findByRole('img', { name: '2 de 3 estrellas' })).toBeInTheDocument();
  });
});
