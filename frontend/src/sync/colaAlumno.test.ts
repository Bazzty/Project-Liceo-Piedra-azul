// Debe ir antes que Dexie: pone una IndexedDB en memoria (jsdom no trae una).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSesionAlumno } from '@/api/alumno';
import { db } from '@/db/db';
import { encolar, enviarPendientes, iniciarSincronizacion, LOTE_MAXIMO } from '@/sync/colaAlumno';

const json = (estado: number, cuerpo: unknown = {}) =>
  Promise.resolve(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const ok = (aceptados = 1, rechazados: unknown[] = []) => json(200, { aceptados, rechazados });

const fetchFalso = vi.fn();

const sesion = (token = 'tok-1', estudianteId = 'est-1') =>
  guardarSesionAlumno({ token, ingresoId: '01JINGRESO0000000000000000', estudianteId, lugar: 'casa' });

const pendiente = (n: number, token = 'tok-1') => ({
  tipo: 'lectura' as const,
  payload: { id: `L${n}`, cuento: 'c1', pagina_hasta: 2, palabras_escuchadas: 0, ocurrido_at: '2026-12-02T10:00:00Z' },
  token,
  creado: '2026-12-02T10:00:00Z',
});

beforeEach(async () => {
  localStorage.clear();
  await db.pendientes.clear();
  fetchFalso.mockReset();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('encolar', () => {
  it('sin niño con token no guarda nada', async () => {
    expect(await encolar({ tipo: 'progreso', estudianteId: 'est-1', payload: { cuento: 'c1' } })).toBe(false);
    expect(await db.pendientes.count()).toBe(0);
  });

  it('si el ítem es de otro niño (supervisión de la docente) no se encola', async () => {
    sesion('tok-1', 'est-1');
    expect(await encolar({ tipo: 'progreso', estudianteId: 'otro', payload: { cuento: 'c1' } })).toBe(false);
    expect(await db.pendientes.count()).toBe(0);
  });

  it('guarda el token y el ingreso, y agrega ingreso_id salvo en el progreso', async () => {
    sesion();
    fetchFalso.mockImplementation(() => json(503, {})); // el envío inmediato falla: lo guardado queda en la cola
    await encolar({ tipo: 'lectura', estudianteId: 'est-1', payload: { id: 'L1' } });
    await encolar({ tipo: 'progreso', estudianteId: 'est-1', payload: { cuento: 'c1' } });
    await enviarPendientes(); // espera a que termine el envío inmediato
    const [lectura, progreso] = await db.pendientes.orderBy('id').toArray();
    expect(lectura).toMatchObject({ token: 'tok-1', ingresoId: '01JINGRESO0000000000000000', payload: { id: 'L1', ingreso_id: '01JINGRESO0000000000000000' } });
    expect(progreso.payload).toEqual({ cuento: 'c1' });
  });
});

describe('enviarPendientes', () => {
  it('envía agrupado por tipo con el token del niño y borra lo aceptado', async () => {
    await db.pendientes.bulkAdd([
      pendiente(1),
      { tipo: 'progreso', payload: { cuento: 'c1', completado: true, ultimo_acceso_at: 'x' }, token: 'tok-1', creado: 'x' },
    ]);
    fetchFalso.mockReturnValue(ok(2));

    expect(await enviarPendientes()).toBe(2);

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe('/api/v1/alumno/registros');
    expect(init.headers.Authorization).toBe('Bearer tok-1');
    const cuerpo = JSON.parse(init.body);
    expect(cuerpo.lecturas).toHaveLength(1);
    expect(cuerpo.progresos).toHaveLength(1);
    expect(await db.pendientes.count()).toBe(0);
  });

  it('los rechazados también se borran: se avisan por consola y no se reintentan', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await db.pendientes.bulkAdd([pendiente(1), pendiente(2)]);
    fetchFalso.mockReturnValue(ok(1, [{ tipo: 'lecturas', id: 'L2', motivo: 'cuento desconocido' }]));

    await enviarPendientes();

    expect(await db.pendientes.count()).toBe(0);
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
  });

  it.each([
    ['red caída', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['error 500', () => json(500, { message: 'x' })],
    ['error 503', () => json(503, {})],
    ['demasiadas peticiones', () => json(429, {})],
  ])('conserva todo ante %s', async (_nombre, respuesta) => {
    await db.pendientes.bulkAdd([pendiente(1), pendiente(2)]);
    fetchFalso.mockImplementation(respuesta);

    expect(await enviarPendientes()).toBe(0);

    expect(await db.pendientes.count()).toBe(2);
  });

  it('tras fallar, un nuevo intento con conexión lo envía', async () => {
    await db.pendientes.add(pendiente(1));
    fetchFalso.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
    await enviarPendientes();
    expect(await db.pendientes.count()).toBe(1);

    fetchFalso.mockReturnValue(ok());
    await enviarPendientes();
    expect(await db.pendientes.count()).toBe(0);
  });

  it('ante un 401 conserva lo de ese token y sigue con el de otro niño', async () => {
    await db.pendientes.bulkAdd([pendiente(1, 'tok-vencido'), pendiente(2, 'tok-bueno')]);
    fetchFalso.mockImplementation((_url: string, init: { headers: { Authorization: string } }) =>
      init.headers.Authorization === 'Bearer tok-vencido' ? json(401, {}) : ok(),
    );

    await enviarPendientes();

    const quedan = await db.pendientes.toArray();
    expect(quedan).toHaveLength(1);
    expect(quedan[0].token).toBe('tok-vencido');
  });

  it('manda lotes de hasta 200', async () => {
    await db.pendientes.bulkAdd(Array.from({ length: LOTE_MAXIMO + 5 }, (_, i) => pendiente(i)));
    fetchFalso.mockImplementation(() => ok());

    await enviarPendientes();

    expect(fetchFalso).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchFalso.mock.calls[0][1].body).lecturas).toHaveLength(LOTE_MAXIMO);
    expect(JSON.parse(fetchFalso.mock.calls[1][1].body).lecturas).toHaveLength(5);
    expect(await db.pendientes.count()).toBe(0);
  });

  it('un 422 por un ítem malo no se lleva a los buenos del lote', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await db.pendientes.bulkAdd([pendiente(1), { ...pendiente(2), payload: { id: 'malo' } }, pendiente(3)]);
    fetchFalso.mockImplementation((_url: string, init: { body: string }) => {
      const cuerpo = JSON.parse(init.body);
      return cuerpo.lecturas.some((l: { id: string }) => l.id === 'malo') ? json(422, {}) : ok();
    });

    await enviarPendientes();

    expect(await db.pendientes.count()).toBe(0);
    // 1 del lote entero + 3 de a uno
    expect(fetchFalso).toHaveBeenCalledTimes(4);
    aviso.mockRestore();
  });

  it('no solapa envíos: si hay uno en curso, el segundo espera el mismo', async () => {
    await db.pendientes.add(pendiente(1));
    let terminar: (r: Promise<Response>) => void = () => {};
    fetchFalso.mockReturnValue(new Promise<Response>((res) => (terminar = (r) => void r.then(res))));

    const primero = enviarPendientes();
    const segundo = enviarPendientes();
    expect(segundo).toBe(primero);
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(1));

    terminar(ok());
    await primero;
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(await db.pendientes.count()).toBe(0);
  });
});

describe('iniciarSincronizacion', () => {
  afterEach(() => vi.useRealTimers());

  it('envía al iniciar, al volver la conexión, al volver a la pestaña y cada 60 s; y se puede detener', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ['setInterval', 'clearInterval'] });
    fetchFalso.mockImplementation(() => ok());
    const hayPendiente = () => db.pendientes.add(pendiente(Math.random()));

    await hayPendiente();
    const detener = iniciarSincronizacion();
    expect(iniciarSincronizacion()).toBe(detener); // una sola vez
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(1));

    await hayPendiente();
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(2));

    await hayPendiente();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(3));

    await hayPendiente();
    vi.advanceTimersByTime(60_000);
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(4));

    detener();
    await hayPendiente();
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(120_000);
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchFalso).toHaveBeenCalledTimes(4);
  });
});
