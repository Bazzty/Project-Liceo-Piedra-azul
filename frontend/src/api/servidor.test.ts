import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calentarIaDeCuentos,
  cambiarActivo,
  cambiarClave,
  cambiarPermisoRevision,
  crearUsuario,
  ErrorDeServidor,
  listarUsuarios,
  restablecerClave, fueCancelada,
  generarAudio,
  generarCuentoConIa,
  iniciarSesionEnServidor,
  olvidarSesionDelServidor,
} from '@/api/servidor';

const responder = (cuerpo: unknown, estado = 200) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const USUARIO = { id: 7, nombre: 'Ana Docente', email: 'ana@liceo.cl', rol: 'docente', debe_cambiar_clave: false, revisa_cuentos: false };
const login = (token: string, usuario: object = USUARIO) => ({ token, usuario });

const AUDIO = { url: '/audio-generado/abc.mp3', voz: 'elevenlabs', enCache: false, respaldo: false };

describe('servidor', () => {
  beforeEach(() => olvidarSesionDelServidor());
  afterEach(() => vi.unstubAllGlobals());

  it('inicia sesión y guarda el token para las siguientes peticiones', async () => {
    vi.stubGlobal('fetch', responder(login('1|abc')));
    expect(await iniciarSesionEnServidor('profe@liceo.cl', 'clave')).toEqual({
      ok: true,
      usuario: { id: '7', nombre: 'Ana Docente', email: 'ana@liceo.cl', rol: 'docente', debeCambiarClave: false, revisaCuentos: false },
    });

    const fetchAudio = responder(AUDIO);
    vi.stubGlobal('fetch', fetchAudio);
    await generarAudio('Hola oso');

    const [url, opciones] = fetchAudio.mock.calls[0];
    expect(url).toBe('/api/v1/audio');
    expect(opciones.headers.Authorization).toBe('Bearer 1|abc');
    expect(JSON.parse(opciones.body)).toEqual({ texto: 'Hola oso' });
  });

  it('si se cierra la sesión mientras inicia, revoca el token que llega tarde y no lo guarda', async () => {
    let terminarLogin!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((resolver) => (terminarLogin = resolver))));
    const sesion = iniciarSesionEnServidor('a@b.cl', 'x');
    olvidarSesionDelServidor();

    const fetchLogout = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchLogout);
    terminarLogin(new Response(JSON.stringify(login('9|tardio')), { status: 200 }));

    await expect(sesion).resolves.toMatchObject({ ok: false });
    expect(fetchLogout.mock.calls[0][0]).toBe('/api/v1/auth/logout');
    expect(fetchLogout.mock.calls[0][1].headers.Authorization).toBe('Bearer 9|tardio');
    await expect(generarAudio('Hola')).rejects.toMatchObject({ estado: 401 });
  });

  it('un inicio nuevo revoca el token anterior, aunque el nuevo falle', async () => {
    vi.stubGlobal('fetch', responder(login('1|viejo')));
    await iniciarSesionEnServidor('a@b.cl', 'x');

    const llamadas = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ message: 'no' }), { status: 401 }));
    vi.stubGlobal('fetch', llamadas);
    await expect(iniciarSesionEnServidor('otra@b.cl', 'mala')).resolves.toEqual({ ok: false, motivo: 'credenciales' });

    const revocacion = llamadas.mock.calls.find(([url]) => url === '/api/v1/auth/logout');
    expect(revocacion?.[1].headers.Authorization).toBe('Bearer 1|viejo');
    await expect(generarAudio('Hola')).rejects.toMatchObject({ estado: 401 });
  });

  describe('calentarIaDeCuentos', () => {
    it('avisa al servidor con la sesión y sin mandar datos', async () => {
      vi.stubGlobal('fetch', responder(login('1|abc')));
      await iniciarSesionEnServidor('a@b.cl', 'x');
      const fetchCalentar = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', fetchCalentar);

      calentarIaDeCuentos();

      const [url, opciones] = fetchCalentar.mock.calls[0];
      expect(url).toBe('/api/v1/cuentos/calentar');
      expect(opciones.method).toBe('POST');
      expect(opciones.headers.Authorization).toBe('Bearer 1|abc');
      expect(opciones.body).toBeUndefined();
    });

    it('sin sesión no llama al servidor', () => {
      const fetchCalentar = vi.fn();
      vi.stubGlobal('fetch', fetchCalentar);

      calentarIaDeCuentos();

      expect(fetchCalentar).not.toHaveBeenCalled();
    });

    it('si el servidor no responde, no lanza error', async () => {
      vi.stubGlobal('fetch', responder(login('1|abc')));
      await iniciarSesionEnServidor('a@b.cl', 'x');
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sin red')));

      expect(() => calentarIaDeCuentos()).not.toThrow();
      await Promise.resolve();
    });
  });

  describe('generarCuentoConIa', () => {
    const PEDIDO = { tema: 'un gato', nivel: 'B', paginas: 4 } as const;
    const conSesion = async () => {
      vi.stubGlobal('fetch', responder(login('1|abc')));
      await iniciarSesionEnServidor('a@b.cl', 'x');
    };

    it('manda el pedido con la sesión y devuelve el borrador', async () => {
      await conSesion();
      const borrador = { titulo: 'El gato', descripcion: '', frases: ['El gato come'] };
      const fetchCuento = responder(borrador);
      vi.stubGlobal('fetch', fetchCuento);

      await expect(generarCuentoConIa(PEDIDO)).resolves.toEqual(borrador);

      const [url, opciones] = fetchCuento.mock.calls[0];
      expect(url).toBe('/api/v1/cuentos/generar');
      expect(opciones.headers.Authorization).toBe('Bearer 1|abc');
      expect(JSON.parse(opciones.body)).toEqual(PEDIDO);
    });

    it('al cancelar corta la petición y no la trata como un error de conexión', async () => {
      await conSesion();
      vi.stubGlobal(
        'fetch',
        // Como el fetch real: rechaza al abortarse, o de inmediato si ya estaba abortada
        vi.fn(
          (_url: string, opciones: RequestInit) =>
            new Promise((_ok, fallar) => {
              if (opciones.signal?.aborted) fallar(new Error('abortado'));
              opciones.signal?.addEventListener('abort', () => fallar(new Error('abortado')));
            }),
        ),
      );
      const control = new AbortController();

      const pedido = generarCuentoConIa(PEDIDO, control.signal);
      control.abort();

      const error = await pedido.catch((e: unknown) => e);
      expect(fueCancelada(error)).toBe(true);
      expect(error).not.toBeInstanceOf(ErrorDeServidor);
    });

    it('sin sesión pide ingresar, sin llamar al servidor', async () => {
      const sinLlamar = vi.fn();
      vi.stubGlobal('fetch', sinLlamar);

      await expect(generarCuentoConIa(PEDIDO)).rejects.toThrow('Para crear el cuento, vuelve a ingresar');
      expect(sinLlamar).not.toHaveBeenCalled();
    });

    it.each([
      [403, 'Tu cuenta no puede crear el cuento: es solo para docentes.'],
      [429, 'Se pidieron muchos cuentos seguidos. Espera un minuto y vuelve a intentar.'],
      [503, 'La IA de cuentos aún no está activada en este servidor.'],
    ])('explica en español un %i', async (estado, mensaje) => {
      await conSesion();
      vi.stubGlobal('fetch', responder({ message: estado === 503 ? mensaje : 'Too Many Attempts.' }, estado));

      await expect(generarCuentoConIa(PEDIDO)).rejects.toMatchObject({ message: mensaje, estado });
    });

    it('rechaza una respuesta sin frases', async () => {
      await conSesion();
      vi.stubGlobal('fetch', responder({ titulo: 'Vacío', frases: [] }));

      await expect(generarCuentoConIa(PEDIDO)).rejects.toMatchObject({ estado: 502 });
    });
  });

  it('al olvidar la sesión revoca el token en el servidor y lo borra aquí', async () => {
    vi.stubGlobal('fetch', responder(login('1|abc')));
    await iniciarSesionEnServidor('a@b.cl', 'x');

    const fetchLogout = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchLogout);
    olvidarSesionDelServidor();

    const [url, opciones] = fetchLogout.mock.calls[0];
    expect(url).toBe('/api/v1/auth/logout');
    expect(opciones.method).toBe('POST');
    expect(opciones.headers.Authorization).toBe('Bearer 1|abc');
    await expect(generarAudio('Hola')).rejects.toMatchObject({ estado: 401 });
    expect(fetchLogout).toHaveBeenCalledTimes(1);
  });

  it('sin token no llama al servidor, y si no hay conexión al cerrar sesión no falla', async () => {
    const sinLlamar = vi.fn();
    vi.stubGlobal('fetch', sinLlamar);
    olvidarSesionDelServidor();
    expect(sinLlamar).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', responder(login('1|abc')));
    await iniciarSesionEnServidor('a@b.cl', 'x');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sin red')));
    expect(() => olvidarSesionDelServidor()).not.toThrow();
  });

  it('si el inicio de sesión sigue en camino, espera en vez de decir que no hay sesión', async () => {
    let terminarLogin!: (r: Response) => void;
    const fetchLogin = vi.fn().mockReturnValue(new Promise<Response>((resolver) => (terminarLogin = resolver)));
    vi.stubGlobal('fetch', fetchLogin);
    const sesion = iniciarSesionEnServidor('a@b.cl', 'x');

    const fetchAudio = responder(AUDIO);
    const audio = generarAudio('Hola');
    vi.stubGlobal('fetch', fetchAudio);
    terminarLogin(new Response(JSON.stringify(login('9|tardio')), { status: 200 }));

    await expect(sesion).resolves.toMatchObject({ ok: true });
    await expect(audio).resolves.toMatchObject({ url: AUDIO.url });
    expect(fetchAudio.mock.calls[0][1].headers.Authorization).toBe('Bearer 9|tardio');
  });

  describe('resultado del ingreso', () => {
    it.each([
      [401, 'credenciales'],
      [422, 'credenciales'],
      [429, 'demasiados'],
      [500, 'sin-conexion'],
    ])('un %i del servidor es «%s»', async (estado, motivo) => {
      vi.stubGlobal('fetch', responder({ message: 'no' }, estado));
      expect(await iniciarSesionEnServidor('a@b.cl', 'mala')).toEqual({ ok: false, motivo });
    });

    it('la red caída es «sin-conexion»', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('red caída')));
      expect(await iniciarSesionEnServidor('a@b.cl', 'x')).toEqual({ ok: false, motivo: 'sin-conexion' });
    });

    it('una respuesta que no es JSON o no trae token es «sin-conexion» y no guarda sesión', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!doctype html><html></html>', { status: 200 })));
      expect(await iniciarSesionEnServidor('a@b.cl', 'x')).toEqual({ ok: false, motivo: 'sin-conexion' });

      vi.stubGlobal('fetch', responder({ usuario: USUARIO }));
      expect(await iniciarSesionEnServidor('a@b.cl', 'x')).toEqual({ ok: false, motivo: 'sin-conexion' });
      await expect(generarAudio('Hola')).rejects.toMatchObject({ estado: 401 });
    });

    it('traduce debe_cambiar_clave y el rol del servidor', async () => {
      vi.stubGlobal('fetch', responder(login('1|a', { ...USUARIO, rol: 'admin', debe_cambiar_clave: true })));
      expect(await iniciarSesionEnServidor('a@b.cl', 'x')).toMatchObject({ ok: true, usuario: { rol: 'admin', debeCambiarClave: true } });
    });
  });

  describe('cuentas y contraseña', () => {
    const conSesion = async () => {
      vi.stubGlobal('fetch', responder(login('1|abc')));
      await iniciarSesionEnServidor('a@b.cl', 'x');
    };
    const CRUDO = { id: 3, nombre: 'Luis', email: 'luis@liceo.cl', rol: 'docente', activo: true, debe_cambiar_clave: true, revisa_cuentos: true };
    const ESPERADO = { id: '3', nombre: 'Luis', email: 'luis@liceo.cl', rol: 'docente', activo: true, debeCambiarClave: true, revisaCuentos: true, cursoIds: [] };

    it('cambiarClave manda los tres campos y acepta un 204', async () => {
      await conSesion();
      const f = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', f);

      await expect(cambiarClave('vieja', 'nueva-larga-1', 'nueva-larga-1')).resolves.toBeUndefined();

      const [url, opciones] = f.mock.calls[0];
      expect(url).toBe('/api/v1/auth/cambiar-clave');
      expect(opciones.method).toBe('POST');
      expect(JSON.parse(opciones.body)).toEqual({ actual: 'vieja', nueva: 'nueva-larga-1', nueva_confirmation: 'nueva-larga-1' });
    });

    it('cambiarClave muestra el primer mensaje de errors en un 422', async () => {
      await conSesion();
      vi.stubGlobal('fetch', responder({ message: 'general', errors: { actual: ['La contraseña actual no es correcta.'] } }, 422));
      await expect(cambiarClave('x', 'y', 'y')).rejects.toMatchObject({ message: 'La contraseña actual no es correcta.', estado: 422 });
    });

    it('listarUsuarios usa GET y pasa a camelCase', async () => {
      await conSesion();
      const f = responder([CRUDO]);
      vi.stubGlobal('fetch', f);

      await expect(listarUsuarios()).resolves.toEqual([ESPERADO]);
      expect(f.mock.calls[0][0]).toBe('/api/v1/usuarios');
      expect(f.mock.calls[0][1].method).toBe('GET');
      expect(f.mock.calls[0][1].body).toBeUndefined();
    });

    it('crearUsuario devuelve la cuenta y su clave temporal', async () => {
      await conSesion();
      const f = responder({ usuario: CRUDO, clave: 'Temporal-123' }, 201);
      vi.stubGlobal('fetch', f);

      await expect(crearUsuario({ nombre: 'Luis', email: 'luis@liceo.cl', revisaCuentos: true })).resolves.toEqual({ usuario: ESPERADO, clave: 'Temporal-123' });
      expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ nombre: 'Luis', email: 'luis@liceo.cl', rol: 'docente', revisa_cuentos: true });
    });

    it('restablecerClave y cambiarActivo llaman a la ruta correcta', async () => {
      await conSesion();
      const f1 = responder({ usuario: CRUDO, clave: 'Otra-456' });
      vi.stubGlobal('fetch', f1);
      await expect(restablecerClave('3')).resolves.toEqual({ usuario: ESPERADO, clave: 'Otra-456' });
      expect(f1.mock.calls[0][0]).toBe('/api/v1/usuarios/3/restablecer-clave');
      expect(f1.mock.calls[0][1].method).toBe('POST');

      const f2 = responder({ ...CRUDO, activo: false });
      vi.stubGlobal('fetch', f2);
      await expect(cambiarActivo('3', false)).resolves.toEqual({ ...ESPERADO, activo: false });
      expect(f2.mock.calls[0][0]).toBe('/api/v1/usuarios/3');
      expect(f2.mock.calls[0][1].method).toBe('PATCH');
      expect(JSON.parse(f2.mock.calls[0][1].body)).toEqual({ activo: false });
    });

    it('cambiarPermisoRevision envía revisa_cuentos por PATCH', async () => {
      await conSesion();
      const f = responder({ ...CRUDO, revisa_cuentos: false });
      vi.stubGlobal('fetch', f);
      await expect(cambiarPermisoRevision('3', false)).resolves.toEqual({ ...ESPERADO, revisaCuentos: false });
      expect(f.mock.calls[0][0]).toBe('/api/v1/usuarios/3');
      expect(f.mock.calls[0][1].method).toBe('PATCH');
      expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ revisa_cuentos: false });
    });

    it('un 403 de administración lo explica en español', async () => {
      await conSesion();
      vi.stubGlobal('fetch', responder({ message: 'This action is unauthorized.' }, 403));
      await expect(listarUsuarios()).rejects.toMatchObject({ message: 'Tu cuenta no puede ver las cuentas: es solo para administración.', estado: 403 });
    });
  });

  it('sin sesión pide ingresar y no llama al servidor', async () => {
    const fetchMock = responder(AUDIO);
    vi.stubGlobal('fetch', fetchMock);

    await expect(generarAudio('Hola')).rejects.toMatchObject({ estado: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('si el token venció avisa y lo olvida', async () => {
    vi.stubGlobal('fetch', responder(login('t')));
    await iniciarSesionEnServidor('a@b.cl', 'x');
    vi.stubGlobal('fetch', responder({ message: 'Unauthenticated.' }, 401));

    await expect(generarAudio('Hola')).rejects.toThrow(/venció/);

    const fetchMock = responder(AUDIO);
    vi.stubGlobal('fetch', fetchMock);
    await expect(generarAudio('Hola')).rejects.toThrow(/vuelve a ingresar/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'Tu cuenta no puede generar audio: es solo para docentes.'],
    [429, 'Se pidieron muchos audios seguidos. Espera un minuto y vuelve a intentar.'],
    [500, 'El servidor tuvo un problema. Intenta de nuevo.'],
    [404, 'No se pudo generar el audio.'],
  ])('traduce el error %i en vez de mostrar el texto en inglés de Laravel', async (estado, mensaje) => {
    vi.stubGlobal('fetch', responder(login('t')));
    await iniciarSesionEnServidor('a@b.cl', 'x');
    vi.stubGlobal('fetch', responder({ message: 'Too Many Attempts. / This action is unauthorized.' }, estado));

    await expect(generarAudio('Hola')).rejects.toMatchObject({ message: mensaje, estado });
  });

  it('una respuesta que no es de la API (p. ej. el index.html de un servidor sin proxy) no se toma por un audio', async () => {
    vi.stubGlobal('fetch', responder(login('t')));
    await iniciarSesionEnServidor('a@b.cl', 'x');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!doctype html><html></html>', { status: 200 })));

    await expect(generarAudio('Hola')).rejects.toThrow('El servidor no respondió como se esperaba');
  });

  it('muestra el mensaje del servidor cuando rechaza el texto o no hay voz', async () => {
    vi.stubGlobal('fetch', responder(login('t')));
    await iniciarSesionEnServidor('a@b.cl', 'x');

    vi.stubGlobal('fetch', responder({ message: 'El texto es muy largo: máximo 600 caracteres por audio.' }, 422));
    await expect(generarAudio('x')).rejects.toThrow('El texto es muy largo: máximo 600 caracteres por audio.');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('red caída')));
    const error = await generarAudio('x').catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeServidor);
    expect(error.message).toBe('No hay conexión con el servidor.');
  });
});
