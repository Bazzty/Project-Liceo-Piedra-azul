import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ControlAulaView } from '@/features/docente/pages/ControlAulaView';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useAuthStore } from '@/shared/store/useAuthStore';

const api = vi.hoisted(() => ({ abrirSesionAula: vi.fn(), cerrarSesionAula: vi.fn(), sesionAulaVigente: vi.fn() }));

vi.mock('@/api', () => ({ useAlumnos: () => [] }));
vi.mock('@/api/alumno', async (original) => ({ ...(await original<typeof import('@/api/alumno')>()), ...api }));
vi.mock('@/features/docente/AdminLayout', () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/features/docente/components/AgendaClase', () => ({ AgendaClase: () => null }));

const sesion = { id: 'ses-1', curso_id: 'c1', agenda_primero: 'hablar', agenda_despues: 'leer', inicio_at: '2026-12-02T09:00:00Z', expira_at: new Date(Date.now() + 90 * 60_000).toISOString() };

const renderVista = () =>
  render(
    <MemoryRouter>
      <ControlAulaView />
    </MemoryRouter>,
  );

describe('ControlAulaView con el servidor', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.values(api).forEach((f) => f.mockReset());
    api.sesionAulaVigente.mockResolvedValue({ ok: true, sesion: null });
    useCursoStore.setState({ cursoId: 'c1' });
    useAjustesStore.setState({ agendaClase: ['hablar', 'leer'] });
    useAuthStore.getState().desactivarSesionAula();
  });

  it('activar abre la clase en el servidor con la agenda elegida y 90 minutos, y la refleja aquí', async () => {
    api.abrirSesionAula.mockResolvedValue({ ok: true, sesion });
    renderVista();
    await userEvent.click(await screen.findByRole('button', { name: /Activar la clase/ }));
    expect(api.abrirSesionAula).toHaveBeenCalledWith('c1', { agendaPrimero: 'hablar', agendaDespues: 'leer', minutos: 90 });
    expect(await screen.findByText('Activa')).toBeInTheDocument();
    expect(useAuthStore.getState().sesionAula).toMatchObject({ id: 'ses-1', agenda: ['hablar', 'leer'] });
    expect(useAuthStore.getState().classroomSessionExpiry).toBe(sesion.expira_at);
  });

  it('si el servidor no la abre, muestra el motivo y no la activa', async () => {
    api.abrirSesionAula.mockResolvedValue({ ok: false, mensaje: 'No hay conexión con el servidor.' });
    renderVista();
    await userEvent.click(await screen.findByRole('button', { name: /Activar la clase/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión con el servidor.');
    expect(useAuthStore.getState().isClassroomSessionActive).toBe(false);
  });

  it('terminar cierra la clase en el servidor y luego aquí; si falla, sigue activa', async () => {
    useAuthStore.getState().activarSesionAulaDelServidor({ id: 'ses-1', expiraAt: sesion.expira_at, agenda: ['hablar', 'leer'] });
    api.sesionAulaVigente.mockResolvedValue({ ok: true, sesion });
    api.cerrarSesionAula.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderVista();
    const terminar = await screen.findByRole('button', { name: /Terminar la clase/ });

    await userEvent.click(terminar);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo terminar la clase');
    expect(useAuthStore.getState().isClassroomSessionActive).toBe(true);

    await userEvent.click(await screen.findByRole('button', { name: /Terminar la clase/ }));
    expect(api.cerrarSesionAula).toHaveBeenLastCalledWith('ses-1');
    expect(await screen.findByText('Inactiva')).toBeInTheDocument();
  });

  it('al abrir la pantalla refleja la clase vigente del servidor', async () => {
    api.sesionAulaVigente.mockResolvedValue({ ok: true, sesion });
    renderVista();
    expect(await screen.findByText('Activa')).toBeInTheDocument();
    expect(api.sesionAulaVigente).toHaveBeenCalledWith('c1');
  });

  it('si este computador no sabe el id de la clase y no se puede consultar al servidor, no la da por terminada', async () => {
    useAuthStore.getState().activarSesionAula(1.5);
    api.sesionAulaVigente.mockResolvedValue({ ok: false });
    renderVista();
    await userEvent.click(await screen.findByRole('button', { name: /Terminar la clase/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo terminar la clase');
    expect(api.cerrarSesionAula).not.toHaveBeenCalled();
    expect(useAuthStore.getState().isClassroomSessionActive).toBe(true);
  });
});
