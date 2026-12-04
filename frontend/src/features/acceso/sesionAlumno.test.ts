import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSesionAlumno, leerSesionAlumno } from '@/api/alumno';
import { db } from '@/db/db';
import { entrarComoAlumno, retomarSesionAlumno, terminarSesionDelAlumno } from '@/features/acceso/sesionAlumno';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useThemeStore } from '@/shared/store/useThemeStore';

const fetchFalso = vi.fn();
const json = (estado: number, cuerpo: unknown = {}) =>
  Promise.resolve(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const estudiante = { id: 'est-1', nombre: 'Sofía', inicial_apellido: 'P', curso_id: 'c1', tema_visual: 'calida', personaje: 'oso' };

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  await Promise.all([db.alumnos.clear(), db.pendientes.clear(), db.tableros.clear(), db.progresos.clear()]);
  useAuthStore.setState({ user: null, role: null, sessionType: null, activeStudentId: null, alumnoToken: null, ingresoId: null, retomandoAlumno: false });
  fetchFalso.mockReset();
  // Todo lo que pide refrescar los datos responde sin datos útiles: aquí se mira la sesión.
  fetchFalso.mockImplementation(() => json(503));
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('entrarComoAlumno', () => {
  it('en casa: deja al niño en Dexie, activo, con rol estudiante, sessionType casa y su token guardado', async () => {
    await entrarComoAlumno({ token: 'tok', ingresoId: 'ing', lugar: 'casa' as const, estudiante }, 'casa');

    expect(await db.alumnos.get('est-1')).toMatchObject({ nombre: 'Sofía', apellido: 'P', temaId: 'calida' });
    expect(useAuthStore.getState()).toMatchObject({ activeStudentId: 'est-1', role: 'estudiante', sessionType: 'casa', alumnoToken: 'tok', ingresoId: 'ing' });
    expect(leerSesionAlumno()).toEqual({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'casa' });
  });

  it('guarda también color, voz y apoyos (banderas) y deja el tema del niño puesto', async () => {
    await entrarComoAlumno(
      { token: 'tok', ingresoId: 'ing', lugar: 'casa' as const, estudiante: { ...estudiante, tema_visual: 'alto-contraste', voz: 'catalina-cl', apoyos: { vozLenta: true, barrido: false } } },
      'casa',
    );

    const local = await db.alumnos.get('est-1');
    expect(local).toMatchObject({ temaId: 'alto-contraste', vozId: 'catalina-cl', apoyos: { vozLenta: { activo: true } } });
    expect(local?.apoyos?.barrido).toBeUndefined();
    expect(useThemeStore.getState().currentTheme).toBe('alto-contraste');
  });

  it('guarda la calma que dejó la docente (actividades y sugerida); sin ella, null = todas', async () => {
    const calma = { actividades: ['respirar', 'sonidos'] as ('respirar' | 'sonidos')[], sugerida: 'sonidos' };
    await entrarComoAlumno({ token: 'tok', ingresoId: 'ing', lugar: 'casa' as const, estudiante: { ...estudiante, calma } }, 'casa');
    expect((await db.alumnos.get('est-1'))?.calma).toEqual(calma);

    await entrarComoAlumno({ token: 'tok', ingresoId: 'ing', lugar: 'casa' as const, estudiante: { ...estudiante, calma: null } }, 'casa');
    expect((await db.alumnos.get('est-1'))?.calma).toBeNull();
  });

  it('en el aula: sessionType aula y, si había una docente, su rol no se pisa', async () => {
    useAuthStore.setState({ user: { id: 'u', nombre: 'Profe', email: 'p@l.cl', role: 'docente', debeCambiarClave: false, revisaCuentos: false }, role: 'docente' });
    await entrarComoAlumno({ token: 'tok', ingresoId: 'ing', lugar: 'casa' as const, estudiante }, 'aula');
    expect(useAuthStore.getState()).toMatchObject({ sessionType: 'aula', role: 'docente', activeStudentId: 'est-1' });
  });
});

describe('terminarSesionDelAlumno', () => {
  it('olvida al niño al instante, vuelve al rol de la docente y cierra el ingreso en el servidor con SU token', async () => {
    sessionStorage.setItem('servidor.token', 'tok-docente');
    useAuthStore.setState({ user: { id: 'u', nombre: 'Profe', email: 'p@l.cl', role: 'docente', debeCambiarClave: false, revisaCuentos: false }, role: 'docente' });
    await entrarComoAlumno({ token: 'tok', ingresoId: 'ing', lugar: 'casa' as const, estudiante }, 'aula');
    fetchFalso.mockClear();

    terminarSesionDelAlumno();

    expect(useAuthStore.getState()).toMatchObject({ activeStudentId: null, alumnoToken: null, sessionType: null, role: 'docente' });
    expect(leerSesionAlumno()).toBeNull();
    await vi.waitFor(() => expect(fetchFalso.mock.calls.some(([url]) => url === '/api/v1/alumno/salir')).toBe(true));
    const salir = fetchFalso.mock.calls.find(([url]) => url === '/api/v1/alumno/salir');
    expect(salir?.[1].headers.Authorization).toBe('Bearer tok');
    expect(sessionStorage.getItem('servidor.token')).toBe('tok-docente'); // la docente sigue con su sesión
  });
});

describe('retomarSesionAlumno', () => {
  it('con un token guardado, pregunta quién es y retoma la sesión', async () => {
    guardarSesionAlumno({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'casa' });
    fetchFalso.mockImplementation((url: string) => (url === '/api/v1/alumno/yo' ? json(200, { estudiante, ingreso_id: 'ing', lugar: 'casa' }) : json(503)));

    await retomarSesionAlumno();

    expect(useAuthStore.getState()).toMatchObject({ activeStudentId: 'est-1', alumnoToken: 'tok', sessionType: 'casa', retomandoAlumno: false });
  });

  it('si el servidor ya no reconoce el token (401), lo olvida y no deja entrar', async () => {
    guardarSesionAlumno({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'casa' });
    fetchFalso.mockImplementation(() => json(401));

    await retomarSesionAlumno();

    expect(useAuthStore.getState()).toMatchObject({ activeStudentId: null, retomandoAlumno: false });
    expect(leerSesionAlumno()).toBeNull();
  });

  it('sin conexión se queda con lo que hay en este navegador', async () => {
    guardarSesionAlumno({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'aula' });
    fetchFalso.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));

    await retomarSesionAlumno();

    expect(useAuthStore.getState()).toMatchObject({ activeStudentId: 'est-1', sessionType: 'aula', alumnoToken: 'tok' });
  });

  it('sin token guardado no hace nada', async () => {
    await retomarSesionAlumno();
    expect(fetchFalso).not.toHaveBeenCalled();
    expect(useAuthStore.getState().retomandoAlumno).toBe(false);
  });
});
