import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MosaicoAlumnos } from '@/features/acceso/pages/MosaicoAlumnos';
import { ROUTES } from '@/app/routes';
import { useAuthStore } from '@/shared/store/useAuthStore';

const alumnos = vi.hoisted(() => ({ lista: [] as { id: string; nombre: string }[] }));
const hablar = vi.hoisted(() => vi.fn());
const api = vi.hoisted(() => ({ entrarDesdeAula: vi.fn(), sesionAulaVigente: vi.fn() }));
const entrarComoAlumno = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('@/api', () => ({ useAlumnos: () => alumnos.lista }));
vi.mock('@/api/alumno', async (original) => ({ ...(await original<typeof import('@/api/alumno')>()), ...api }));
vi.mock('@/features/acceso/sesionAlumno', () => ({ entrarComoAlumno }));
vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => hablar }));
vi.mock('@/app/layouts/MainLayout', () => ({ MainLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const renderMosaico = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.aulaAlumnos]}>
      <Routes>
        <Route path={ROUTES.aulaAlumnos} element={<MosaicoAlumnos />} />
        <Route path={ROUTES.aulaEspera} element={<p>Espera</p>} />
        <Route path={ROUTES.menu} element={<p>Menú</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe('MosaicoAlumnos sin estudiantes', () => {
  it('muestra un texto breve para la docente y ningún botón de alumno', () => {
    alumnos.lista = [];
    renderMosaico();
    expect(screen.getByText(/Aún no hay estudiantes/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('MosaicoAlumnos con la clase del servidor', () => {
  beforeEach(() => {
    localStorage.clear();
    alumnos.lista = [{ id: 'est-1', nombre: 'Sofía' }];
    hablar.mockClear();
    api.entrarDesdeAula.mockReset();
    entrarComoAlumno.mockClear();
    useAuthStore.setState({
      sesionAula: { id: 'ses-1', expiraAt: new Date(Date.now() + 3_600_000).toISOString(), agenda: ['leer', 'hablar'] },
      isClassroomSessionActive: true,
    });
  });

  it('al tocar una cara pide el ingreso con la sesión de aula, entra como alumno de aula y va al menú', async () => {
    const ingreso = { ok: true, token: 't', ingresoId: 'i', estudiante: { id: 'est-1', nombre: 'Sofía' } };
    api.entrarDesdeAula.mockResolvedValue(ingreso);
    renderMosaico();
    await userEvent.click(screen.getByRole('button', { name: /Sofía/ }));
    expect(api.entrarDesdeAula).toHaveBeenCalledWith('ses-1', 'est-1');
    expect(entrarComoAlumno).toHaveBeenCalledWith(ingreso, 'aula');
    expect(await screen.findByText('Menú')).toBeInTheDocument();
  });

  it('si el servidor dice que no hay clase vigente: voz «La clase aún no empieza» y vuelve a la espera', async () => {
    api.entrarDesdeAula.mockResolvedValue({ ok: false, motivo: 'sin-sesion' });
    renderMosaico();
    await userEvent.click(screen.getByRole('button', { name: /Sofía/ }));
    expect(hablar).toHaveBeenCalledWith('La clase aún no empieza');
    expect(await screen.findByText('Espera')).toBeInTheDocument();
    expect(useAuthStore.getState().isClassroomSessionActive).toBe(false);
    expect(entrarComoAlumno).not.toHaveBeenCalled();
  });

  it('sin conexión se queda en el mosaico con un aviso con voz y dibujo', async () => {
    api.entrarDesdeAula.mockResolvedValue({ ok: false, motivo: 'sin-conexion' });
    renderMosaico();
    await userEvent.click(screen.getByRole('button', { name: /Sofía/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No pude entrar. Pide ayuda a tu profe.');
    expect(screen.getByAltText('Una mano que pide ayuda')).toBeInTheDocument();
    expect(hablar).toHaveBeenCalledWith('No pude entrar. Pide ayuda a tu profe.');
  });
});
