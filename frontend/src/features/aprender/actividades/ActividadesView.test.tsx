import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '@/app/routes';
import { ActividadesView } from '@/features/aprender/actividades/ActividadesView';
import { useAuthStore } from '@/shared/store/useAuthStore';

const datos = vi.hoisted(() => ({ alumno: {} as Record<string, unknown> }));

vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  useAlumno: () => datos.alumno,
  useCuento: () => ({ id: 'c1', titulo: 'El sol', estado: 'publicado', paginas: [] }),
  useCuentos: () => [],
  useRegistrosDeAlumno: () => [],
  crearRegistro: vi.fn(),
}));
vi.mock('@/features/estrellas/useColeccion', () => ({ useColeccion: () => ({ progresos: [], siguiente: null, cuentosConActividad: new Set() }) }));

const renderJuegos = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.actividades('nivel-a', 'c1')]}>
      <Routes>
        <Route path={ROUTES.actividades(':nivelId', ':cuentoId')} element={<ActividadesView />} />
        <Route path={ROUTES.catalogo(':nivelId')} element={<p>Catálogo de cuentos</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe('ActividadesView con los juegos en pausa', () => {
  beforeEach(() => {
    useAuthStore.setState({ activeStudentId: 'ana', role: 'estudiante', sessionType: 'casa', supervision: false });
  });

  it('con la pausa vigente vuelve a los cuentos', () => {
    datos.alumno = { id: 'ana', nombre: 'Ana', pausas: { tienda: null, juegos: new Date(Date.now() + 3_600_000).toISOString() } };
    renderJuegos();
    expect(screen.getByText('Catálogo de cuentos')).toBeInTheDocument();
  });

  it('con la pausa vencida (o sin pausa) no redirige', () => {
    datos.alumno = { id: 'ana', nombre: 'Ana', pausas: { tienda: null, juegos: new Date(Date.now() - 1000).toISOString() } };
    renderJuegos();
    expect(screen.queryByText('Catálogo de cuentos')).not.toBeInTheDocument();
  });
});
