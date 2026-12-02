import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/servidor', () => ({ olvidarSesionDelServidor: vi.fn(), iniciarSesionEnServidor: vi.fn() }));

const HORA = 60 * 60 * 1000;
const T0 = new Date('2026-03-02T09:00:00Z');

/** Carga el store desde cero, como al recargar la página: solo queda lo que hay en localStorage. */
const cargarStore = async () => {
  vi.resetModules();
  return (await import('@/shared/store/useAuthStore')).useAuthStore;
};

describe('sesión de aula', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  it('al activarla vence a las 1,5 horas', async () => {
    const store = await cargarStore();
    store.getState().activarSesionAula();
    expect(store.getState().isClassroomSessionActive).toBe(true);

    vi.setSystemTime(T0.getTime() + 1.5 * HORA - 1000);
    store.getState().checkSessionTimeout();
    expect(store.getState().isClassroomSessionActive).toBe(true);

    vi.setSystemTime(T0.getTime() + 1.5 * HORA + 1000);
    store.getState().checkSessionTimeout();
    expect(store.getState().isClassroomSessionActive).toBe(false);
    expect(localStorage.getItem('classroomSessionExpiry')).toBeNull();
  });

  it('al recargar con la sesión vencida arranca inactiva y limpia localStorage', async () => {
    localStorage.setItem('isClassroomSessionActive', 'true');
    localStorage.setItem('classroomSessionExpiry', new Date(T0.getTime() - 1000).toISOString());

    const store = await cargarStore();

    expect(store.getState().isClassroomSessionActive).toBe(false);
    expect(store.getState().classroomSessionExpiry).toBeNull();
    expect(localStorage.getItem('isClassroomSessionActive')).toBe('false');
    expect(localStorage.getItem('classroomSessionExpiry')).toBeNull();
  });

  it('al recargar con la sesión vigente sigue activa y todavía vence a su hora', async () => {
    const expiry = new Date(T0.getTime() + HORA).toISOString();
    localStorage.setItem('isClassroomSessionActive', 'true');
    localStorage.setItem('classroomSessionExpiry', expiry);

    const store = await cargarStore();
    expect(store.getState().isClassroomSessionActive).toBe(true);
    expect(store.getState().classroomSessionExpiry).toBe(expiry);

    vi.setSystemTime(T0.getTime() + HORA + 1000);
    store.getState().checkSessionTimeout();
    expect(store.getState().isClassroomSessionActive).toBe(false);
  });

  it('activa sin fecha válida arranca inactiva', async () => {
    localStorage.setItem('isClassroomSessionActive', 'true');
    const store = await cargarStore();
    expect(store.getState().isClassroomSessionActive).toBe(false);
  });

  it('al vencer sale el aviso de sesión de aula finalizada; al cerrarla la docente, no', async () => {
    vi.resetModules();
    const { useAuthStore } = await import('@/shared/store/useAuthStore');
    const { SessionTimeoutModal } = await import('@/features/acceso/SessionTimeoutModal');
    render(
      <MemoryRouter>
        <SessionTimeoutModal />
      </MemoryRouter>,
    );

    act(() => useAuthStore.getState().activarSesionAula());
    act(() => useAuthStore.getState().desactivarSesionAula());
    expect(screen.queryByText('¡Sesión de Aula Finalizada!')).not.toBeInTheDocument();

    act(() => useAuthStore.getState().activarSesionAula());
    vi.setSystemTime(T0.getTime() + 1.5 * HORA + 1000);
    act(() => useAuthStore.getState().checkSessionTimeout());
    expect(screen.getByText('¡Sesión de Aula Finalizada!')).toBeInTheDocument();
  });

  it('al activarla con la clase del servidor, vence cuando dice el servidor y la recarga la conserva', async () => {
    const expiraAt = new Date(T0.getTime() + 90 * 60 * 1000).toISOString();
    const sesion = { id: 'ses-1', expiraAt, agenda: ['leer', 'estrellas'] as ['leer', 'estrellas'] };
    let store = await cargarStore();
    store.getState().activarSesionAulaDelServidor(sesion);
    expect(store.getState()).toMatchObject({ isClassroomSessionActive: true, classroomSessionExpiry: expiraAt, sesionAula: sesion });

    store = await cargarStore(); // recarga de la página
    expect(store.getState().sesionAula).toEqual(sesion);

    vi.setSystemTime(T0.getTime() + 91 * 60 * 1000);
    store.getState().checkSessionTimeout();
    expect(store.getState().isClassroomSessionActive).toBe(false);
    expect(localStorage.getItem('sesionAula')).toBeNull();
  });

  it('al terminar la clase se olvida la sesión del servidor', async () => {
    const store = await cargarStore();
    store.getState().activarSesionAulaDelServidor({ id: 'ses-1', expiraAt: new Date(T0.getTime() + HORA).toISOString(), agenda: ['leer', 'hablar'] });
    store.getState().desactivarSesionAula();
    expect(store.getState().sesionAula).toBeNull();
    expect(localStorage.getItem('sesionAula')).toBeNull();
  });
});
