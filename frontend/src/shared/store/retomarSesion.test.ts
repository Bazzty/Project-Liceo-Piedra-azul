import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { retomarSesion } from '@/shared/store/retomarSesion';

const CLAVE_TOKEN = 'servidor.token';

const respuesta = (estado: number, cuerpo?: unknown) =>
  new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } });

describe('retomar la sesión del panel al recargar', () => {
  beforeEach(() => {
    sessionStorage.clear();
    useAuthStore.setState({ user: null, role: null, retomandoSesion: false });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sin token guardado no llama al servidor', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await retomarSesion();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('con token válido recupera la cuenta y su permiso', async () => {
    sessionStorage.setItem(CLAVE_TOKEN, 'tok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta(200, { id: 'u1', nombre: 'Ana', email: 'a@l.cl', rol: 'docente', debe_cambiar_clave: false, revisa_cuentos: true })));
    await retomarSesion();
    const { user, role, retomandoSesion } = useAuthStore.getState();
    expect(role).toBe('docente');
    expect(user).toMatchObject({ id: 'u1', revisaCuentos: true, debeCambiarClave: false });
    expect(retomandoSesion).toBe(false);
  });

  it('con token vencido (401) lo borra y deja la sesión cerrada', async () => {
    sessionStorage.setItem(CLAVE_TOKEN, 'tok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta(401, { message: 'Unauthenticated.' })));
    await retomarSesion();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().retomandoSesion).toBe(false);
    expect(sessionStorage.getItem(CLAVE_TOKEN)).toBeNull();
  });

  it('sin conexión conserva el token para reintentar', async () => {
    sessionStorage.setItem(CLAVE_TOKEN, 'tok');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await retomarSesion();
    expect(useAuthStore.getState().user).toBeNull();
    expect(sessionStorage.getItem(CLAVE_TOKEN)).toBe('tok');
  });
});

describe('logout con un niño activo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('cierra también su ingreso en el servidor (POST /alumno/salir con su token) y borra su sesión guardada', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(respuesta(204)));
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem('alumno.sesion', JSON.stringify({ token: 'tok-nino', ingresoId: 'i', estudianteId: 'est-1', lugar: 'aula' }));
    useAuthStore.setState({ activeStudentId: 'est-1', alumnoToken: 'tok-nino' });

    useAuthStore.getState().logout();

    await vi.waitFor(() => expect(fetchMock.mock.calls.some((c) => (c as unknown as [string])[0].endsWith('/alumno/salir'))).toBe(true));
    const llamada = fetchMock.mock.calls.find((c) => (c as unknown as [string])[0].endsWith('/alumno/salir')) as unknown as [string, { headers: { Authorization: string } }];
    expect(llamada[1].headers.Authorization).toBe('Bearer tok-nino');
    expect(localStorage.getItem('alumno.sesion')).toBeNull();
    expect(useAuthStore.getState().activeStudentId).toBeNull();
  });
});
