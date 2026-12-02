// Debe ir antes que Dexie: pone una IndexedDB en memoria (jsdom no trae una).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSesionAlumno } from '@/api/alumno';
import { db } from '@/db/db';
import { encolar, enviarPendientes, EDAD_MAXIMA_MS, GRACIA_SIN_SESION_MS, iniciarSincronizacion, LOTE_MAXIMO } from '@/sync/colaAlumno';
import { useAuthStore } from '@/shared/store/useAuthStore';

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

  it('sin ingreso en la sesión solo encola el progreso: lo demás no se guarda (el servidor lo rechazaría)', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchFalso.mockImplementation(() => json(503, {}));
    useAuthStore.setState({ alumnoToken: 'tok-mem', activeStudentId: 'est-1', ingresoId: null, supervision: false });

    expect(await encolar({ tipo: 'lectura', estudianteId: 'est-1', payload: { id: 'L1' } })).toBe(false);
    expect(await encolar({ tipo: 'juego', estudianteId: 'est-1', payload: { id: 'J1' } })).toBe(false);
    expect(await encolar({ tipo: 'calma', estudianteId: 'est-1', payload: { id: 'C1' } })).toBe(false);
    expect(await encolar({ tipo: 'tablero', estudianteId: 'est-1', payload: { id: 'T1' } })).toBe(false);
    expect(await encolar({ tipo: 'progreso', estudianteId: 'est-1', payload: { cuento: 'c1' } })).toBe(true);
    await enviarPendientes();

    const guardados = await db.pendientes.toArray();
    expect(guardados.map((p) => p.tipo)).toEqual(['progreso']);
    expect(guardados.some((p) => p.ingresoId === '' || p.payload.ingreso_id === '')).toBe(false);
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
    useAuthStore.setState({ alumnoToken: null, activeStudentId: null, ingresoId: null });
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
  it('un rechazo por «ingreso no válido» se registra con claridad y se descarta', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await db.pendientes.add(pendiente(1));
    fetchFalso.mockImplementation(() => ok(0, [{ tipo: 'lectura', id: 'L1', motivo: 'ingreso no válido' }]));

    await enviarPendientes();

    expect(error).toHaveBeenCalledWith(expect.stringContaining('ingreso no válido'), expect.objectContaining({ id: 'L1' }));
    expect(await db.pendientes.count()).toBe(0);
    error.mockRestore();
  });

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

describe('descarte y errores de la cola', () => {
  const hace = (ms: number) => new Date(Date.now() - ms).toISOString();

  it.each([403, 404, 405])('un %i no borra la actividad del niño', async (estado) => {
    await db.pendientes.add({ ...pendiente(1), creado: hace(1000) });
    fetchFalso.mockImplementation(() => json(estado, {}));
    expect(await enviarPendientes()).toBe(0);
    expect(await db.pendientes.count()).toBe(1);
  });

  it('un 403 de un niño no frena el envío de los de otro', async () => {
    await db.pendientes.bulkAdd([{ ...pendiente(1, 'tok-malo'), creado: hace(1000) }, { ...pendiente(2, 'tok-bueno'), creado: hace(1000) }]);
    fetchFalso.mockImplementation((_u: string, init: { headers: { Authorization: string } }) =>
      init.headers.Authorization === 'Bearer tok-malo' ? json(403, {}) : ok(),
    );
    await enviarPendientes();
    expect((await db.pendientes.toArray()).map((p) => p.token)).toEqual(['tok-malo']);
  });

  it('lo más viejo de 7 días se descarta sin enviarse', async () => {
    await db.pendientes.bulkAdd([{ ...pendiente(1), creado: hace(EDAD_MAXIMA_MS + 1000) }, { ...pendiente(2), creado: hace(1000) }]);
    fetchFalso.mockImplementation(() => json(503, {}));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await enviarPendientes();
    const quedan = await db.pendientes.toArray();
    expect(quedan).toHaveLength(1);
    expect((quedan[0].payload as { id: string }).id).toBe('L2');
  });

  it('un 401 marca los ítems de ese token; pasada la gracia se descartan y los de otro niño siguen', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await db.pendientes.bulkAdd([{ ...pendiente(1, 'tok-vencido'), creado: hace(1000) }, { ...pendiente(2, 'tok-bueno'), creado: hace(1000) }]);
    fetchFalso.mockImplementation((_u: string, init: { headers: { Authorization: string } }) =>
      init.headers.Authorization === 'Bearer tok-vencido' ? json(401, {}) : ok(),
    );
    await enviarPendientes();
    let quedan = await db.pendientes.toArray();
    expect(quedan).toHaveLength(1);
    expect(quedan[0].sinSesionDesde).toBeTruthy();

    await db.pendientes.update(quedan[0].id as number, { sinSesionDesde: hace(GRACIA_SIN_SESION_MS + 1000) });
    await enviarPendientes();
    quedan = await db.pendientes.toArray();
    expect(quedan).toHaveLength(0);
  });

  it('si la respuesta trae `rechazados` como ids, igual se da por atendido el lote', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await db.pendientes.bulkAdd([pendiente(1), pendiente(2)]);
    fetchFalso.mockReturnValue(ok(1, ['L2']));
    await enviarPendientes();
    expect(await db.pendientes.count()).toBe(0);
  });

  it('sin localStorage igual se encola, con la sesión que tiene el store', async () => {
    fetchFalso.mockImplementation(() => json(503, {}));
    const lectura = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('sin almacenamiento');
    });
    useAuthStore.setState({ activeStudentId: 'est-1', alumnoToken: 'tok-1', ingresoId: 'ing', supervision: false });
    expect(await encolar({ tipo: 'lectura', estudianteId: 'est-1', payload: { id: 'L1' } })).toBe(true);
    lectura.mockRestore();
    await enviarPendientes();
    expect(await db.pendientes.count()).toBe(1);
    useAuthStore.setState({ activeStudentId: null, alumnoToken: null, ingresoId: null });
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
