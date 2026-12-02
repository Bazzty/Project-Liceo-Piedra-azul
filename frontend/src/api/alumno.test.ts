import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { borrarDibujo, dibujos, guardarDibujo, entrarDesdeAula, enviarRegistros, leerSesionAlumno, guardarSesionAlumno, loginConCodigo, tareas, alVencerLaSesionDelAlumno } from '@/api/alumno';

const respuesta = (estado: number, cuerpo?: unknown) =>
  Promise.resolve(new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const ingreso = {
  token: 'tok-1',
  ingreso_id: '01JABCDEFGHJKMNPQRSTVWXYZ0',
  estudiante: { id: 'est-1', nombre: 'Sofía', inicial_apellido: 'P', curso_id: 'c1', tema_visual: 'suave', personaje: 'oso' },
};

describe('loginConCodigo', () => {
  const fetchFalso = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => {
    fetchFalso.mockReset();
    vi.unstubAllGlobals();
  });

  it('200: devuelve el token, el ingreso y el estudiante, y manda el código', async () => {
    fetchFalso.mockReturnValue(respuesta(200, ingreso));
    const r = await loginConCodigo('123450');
    expect(r).toMatchObject({ ok: true, token: 'tok-1', ingresoId: '01JABCDEFGHJKMNPQRSTVWXYZ0', estudiante: { id: 'est-1', nombre: 'Sofía' } });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe('/api/v1/alumno/login');
    expect(JSON.parse(init.body)).toEqual({ codigo: '123450' });
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('422: el código no existe', async () => {
    fetchFalso.mockReturnValue(respuesta(422, { message: 'x' }));
    expect(await loginConCodigo('00000')).toEqual({ ok: false, motivo: 'codigo' });
  });

  it('423: pausa, con los segundos que dice el servidor', async () => {
    fetchFalso.mockReturnValue(respuesta(423, { segundos: 42 }));
    expect(await loginConCodigo('00000')).toEqual({ ok: false, motivo: 'pausa', segundos: 42 });
  });

  it('429: demasiados intentos', async () => {
    fetchFalso.mockReturnValue(respuesta(429, {}));
    expect(await loginConCodigo('00000')).toEqual({ ok: false, motivo: 'demasiados' });
  });

  it.each([500, 503])('%i y la red caída cuentan como sin conexión', async (estado) => {
    fetchFalso.mockReturnValueOnce(respuesta(estado, { message: 'x' }));
    expect(await loginConCodigo('123450')).toEqual({ ok: false, motivo: 'sin-conexion' });
    fetchFalso.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await loginConCodigo('123450')).toEqual({ ok: false, motivo: 'sin-conexion' });
  });

  it('un 200 que no es la API (sin proxy devuelve el index.html) es sin conexión', async () => {
    fetchFalso.mockReturnValue(Promise.resolve(new Response('<html></html>', { status: 200 })));
    expect(await loginConCodigo('123450')).toEqual({ ok: false, motivo: 'sin-conexion' });
  });
});

describe('con el token del niño', () => {
  const fetchFalso = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => {
    fetchFalso.mockReset();
    alVencerLaSesionDelAlumno(null);
    vi.unstubAllGlobals();
  });

  it('manda su token y, si el servidor responde 401, borra su sesión y avisa', async () => {
    guardarSesionAlumno({ token: 'tok-1', ingresoId: 'i', estudianteId: 'est-1', lugar: 'casa' });
    const avisar = vi.fn();
    alVencerLaSesionDelAlumno(avisar);
    fetchFalso.mockReturnValue(respuesta(401, { message: 'x' }));

    const r = await tareas();

    expect(fetchFalso.mock.calls[0][1].headers.Authorization).toBe('Bearer tok-1');
    expect(r).toEqual({ ok: false, sinSesion: true });
    expect(leerSesionAlumno()).toBeNull();
    expect(avisar).toHaveBeenCalledTimes(1);
  });

  it('un 401 de un token que ya no es el de la sesión no la cierra', async () => {
    guardarSesionAlumno({ token: 'tok-nuevo', ingresoId: 'i', estudianteId: 'est-2', lugar: 'casa' });
    fetchFalso.mockReturnValue(respuesta(401, {}));
    const r = await enviarRegistros('tok-viejo', { progresos: [] });
    expect(r).toMatchObject({ ok: false, sinSesion: true });
    expect(leerSesionAlumno()?.token).toBe('tok-nuevo');
  });

  it('entrarDesdeAula usa el token de la docente, nunca el del niño', async () => {
    sessionStorage.setItem('servidor.token', 'tok-docente');
    guardarSesionAlumno({ token: 'tok-nino', ingresoId: 'i', estudianteId: 'otro', lugar: 'aula' });
    fetchFalso.mockReturnValue(respuesta(201, ingreso));

    const r = await entrarDesdeAula('ses-1', 'est-1');

    expect(r).toMatchObject({ ok: true, token: 'tok-1' });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe('/api/v1/sesiones-aula/ses-1/ingresos');
    expect(init.headers.Authorization).toBe('Bearer tok-docente');
    expect(JSON.parse(init.body)).toEqual({ estudiante_id: 'est-1' });
  });

  it('entrarDesdeAula: 409 y 404 son «sin sesión»; sin token de docente, «docente»', async () => {
    sessionStorage.setItem('servidor.token', 'tok-docente');
    fetchFalso.mockReturnValueOnce(respuesta(409, { message: 'La sesión de aula ya terminó.' }));
    expect(await entrarDesdeAula('ses-1', 'est-1')).toEqual({ ok: false, motivo: 'sin-sesion' });
    fetchFalso.mockReturnValueOnce(respuesta(404, {}));
    expect(await entrarDesdeAula('ses-1', 'est-1')).toEqual({ ok: false, motivo: 'sin-sesion' });
    sessionStorage.clear();
    expect(await entrarDesdeAula('ses-1', 'est-1')).toEqual({ ok: false, motivo: 'docente' });
  });
});

describe('tiempo máximo de las peticiones', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('si el servidor no contesta en 10 s se cancela y cuenta como sin conexión', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('abort', 'AbortError'))))),
    );
    const pendiente = loginConCodigo('123450');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await pendiente).toEqual({ ok: false, motivo: 'sin-conexion' });
  });

  it('enviarRegistros también corta: sin respuesta no es 4xx ni sesión vencida', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('abort', 'AbortError'))))),
    );
    const pendiente = enviarRegistros('tok', {});
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await pendiente).toMatchObject({ ok: false, estado: 0, sinSesion: false, definitivo: false });
  });

  it('403 y 404 no son definitivos; 422 sí', async () => {
    for (const [estado, definitivo] of [[403, false], [404, false], [405, false], [422, true]] as const) {
      vi.stubGlobal('fetch', vi.fn(() => respuesta(estado, {})));
      expect(await enviarRegistros('tok', {})).toMatchObject({ ok: false, estado, definitivo });
    }
  });
});

describe('dibujos del niño', () => {
  const fetchFalso = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    guardarSesionAlumno({ token: 'tok-1', ingresoId: 'i', estudianteId: 'est-1', lugar: 'casa' });
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => {
    fetchFalso.mockReset();
    vi.unstubAllGlobals();
  });

  it('guardarDibujo: POST con id e imagen y el token del niño; 201 → ok', async () => {
    fetchFalso.mockReturnValue(respuesta(201, { id: 'ID1', creado: '2026-12-02T10:00:00Z', imagen: 'data:image/webp;base64,QQ==' }));
    const r = await guardarDibujo('ID1', 'data:image/webp;base64,QQ==');
    expect(r).toMatchObject({ ok: true, dibujo: { id: 'ID1' } });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe('/api/v1/alumno/dibujos');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok-1');
    expect(JSON.parse(init.body)).toEqual({ id: 'ID1', imagen: 'data:image/webp;base64,QQ==' });
  });

  it.each([
    [422, true],
    [413, true],
    [503, false],
    [401, false],
    [0, false],
  ])('guardarDibujo: %i → definitivo=%s', async (estado, definitivo) => {
    if (estado === 0) fetchFalso.mockRejectedValue(new TypeError('red'));
    else fetchFalso.mockReturnValue(respuesta(estado, { message: 'x' }));
    expect(await guardarDibujo('ID1', 'x')).toEqual({ ok: false, definitivo });
  });

  it('guardarDibujo: sin sesión del niño ni token no hace ninguna petición', async () => {
    localStorage.clear();
    expect(await guardarDibujo('ID1', 'x')).toEqual({ ok: false, definitivo: false });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('dibujos: GET con la lista; borrarDibujo: DELETE 204 → true, 404 → true, 500 → false', async () => {
    fetchFalso.mockReturnValue(respuesta(200, [{ id: 'a', creado: 'x', imagen: 'y' }]));
    expect(await dibujos()).toEqual({ ok: true, datos: [{ id: 'a', creado: 'x', imagen: 'y' }] });
    expect(fetchFalso.mock.calls[0][0]).toBe('/api/v1/alumno/dibujos');

    fetchFalso.mockReturnValueOnce(respuesta(204));
    expect(await borrarDibujo('a')).toBe(true);
    expect(fetchFalso.mock.calls[1][0]).toBe('/api/v1/alumno/dibujos/a');
    expect(fetchFalso.mock.calls[1][1].method).toBe('DELETE');
    fetchFalso.mockReturnValueOnce(respuesta(404, {}));
    expect(await borrarDibujo('a')).toBe(true);
    fetchFalso.mockReturnValueOnce(respuesta(500, {}));
    expect(await borrarDibujo('a')).toBe(false);
  });
});
