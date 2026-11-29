/**
 * Cliente de la API del servidor (Laravel). Es opcional: sin servidor la app sigue funcionando con sus datos
 * locales, y solo las funciones que lo necesitan (como generar audio) avisan que no hay conexión.
 * El token vive en sessionStorage: se borra al cerrar la pestaña y vence a las 12 horas.
 */
const BASE = '/api/v1';
const CLAVE_TOKEN = 'servidor.token';

export class ErrorDeServidor extends Error {
  readonly estado: number;

  constructor(mensaje: string, estado: number) {
    super(mensaje);
    this.name = 'ErrorDeServidor';
    this.estado = estado;
  }
}

const leerToken = (): string | null => {
  try {
    return sessionStorage.getItem(CLAVE_TOKEN);
  } catch {
    return null;
  }
};

const guardarToken = (token: string | null) => {
  try {
    if (token) sessionStorage.setItem(CLAVE_TOKEN, token);
    else sessionStorage.removeItem(CLAVE_TOKEN);
  } catch {
    // Sin sessionStorage (modo privado estricto): el audio pedirá ingresar de nuevo.
  }
};

/** Estados en los que el mensaje del servidor ya viene en español y dice algo útil (texto largo, sin voz). */
const CON_MENSAJE_PROPIO = new Set([422, 503]);

/** Sin conexión no se insiste: el token vence solo a las 12 horas. */
const revocarToken = (token: string) => {
  fetch(`${BASE}/auth/logout`, {
    method: 'POST',
    keepalive: true,
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
};

/** Sube cada vez que la sesión termina: un inicio que responde tarde ve que ya no vale y revoca su token. */
let turnoDeSesion = 0;

/** Borra el token de esta pestaña y lo revoca en el servidor. */
export const olvidarSesionDelServidor = () => {
  turnoDeSesion += 1;
  const token = leerToken();
  guardarToken(null);
  if (token) revocarToken(token);
};

export type RolDeUsuario = 'admin' | 'docente' | 'revisor';

export interface UsuarioDelServidor {
  id: string;
  nombre: string;
  email: string;
  rol: RolDeUsuario;
  debeCambiarClave: boolean;
}

export type ResultadoDeIngreso =
  | { ok: true; usuario: UsuarioDelServidor }
  | { ok: false; motivo: 'credenciales' | 'sin-conexion' | 'demasiados' };

interface UsuarioCrudo {
  id: number | string;
  nombre: string;
  email: string;
  rol: RolDeUsuario;
  activo?: boolean;
  debe_cambiar_clave?: boolean;
}

const aUsuario = (u: UsuarioCrudo): UsuarioDelServidor => ({
  id: String(u.id),
  nombre: u.nombre,
  email: u.email,
  rol: u.rol,
  debeCambiarClave: Boolean(u.debe_cambiar_clave),
});

let inicioEnCurso: Promise<unknown> | null = null;

/**
 * Inicia sesión en el servidor: él decide si las credenciales sirven y qué rol tiene la cuenta.
 * Si la docente pide un audio antes de que termine, `pedirConSesion` espera este inicio en vez de decir que no hay sesión.
 * Parte de cero: el token anterior, si había, se revoca para que no quede vivo sin que nadie lo tenga.
 */
export function iniciarSesionEnServidor(email: string, password: string): Promise<ResultadoDeIngreso> {
  olvidarSesionDelServidor();
  const inicio = pedirSesion(email, password, turnoDeSesion).finally(() => {
    if (inicioEnCurso === inicio) inicioEnCurso = null;
  });
  inicioEnCurso = inicio;
  return inicio;
}

async function pedirSesion(email: string, password: string, turno: number): Promise<ResultadoDeIngreso> {
  try {
    const respuesta = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (respuesta.status === 401 || respuesta.status === 422) return { ok: false, motivo: 'credenciales' };
    if (respuesta.status === 429) return { ok: false, motivo: 'demasiados' };
    if (!respuesta.ok) return { ok: false, motivo: 'sin-conexion' };
    // Sin proxy, /api devuelve el index.html con 200: no es JSON ni trae token.
    const datos = (await respuesta.json().catch(() => null)) as { token?: string; usuario?: UsuarioCrudo } | null;
    if (!datos?.token || !datos.usuario) return { ok: false, motivo: 'sin-conexion' };
    if (turno !== turnoDeSesion) {
      revocarToken(datos.token);
      return { ok: false, motivo: 'sin-conexion' };
    }
    guardarToken(datos.token);
    return { ok: true, usuario: aUsuario(datos.usuario) };
  } catch {
    return { ok: false, motivo: 'sin-conexion' };
  }
}

export interface AudioGenerado {
  /** Ruta pública del MP3 (relativa: sirve en cualquier dominio). */
  url: string;
  voz: 'elevenlabs' | 'piper';
  /** El servidor ya lo tenía: no gastó cuota de la API de voz. */
  enCache: boolean;
  /** Se usó la voz local porque la API de voz no respondió. */
  respaldo: boolean;
}

/** Lo que cambia entre una petición y otra: cómo se le nombra la acción a la docente. */
interface Accion {
  /** Qué se estaba haciendo, para los mensajes: «generar audio», «crear el cuento». */
  nombre: string;
  /** Mensaje cuando falla sin una explicación mejor. */
  fallo: string;
  /** Mensaje cuando el servidor dice que se pidió demasiado (429). */
  demasiado: string;
  /** Quién sí puede, para el mensaje de 403 (por omisión, docentes). */
  soloPara?: string;
}

type Metodo = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** Hace una petición con la sesión de la docente. Laravel responde en inglés a un 403 o 429, así que no se muestra tal cual. */
async function pedirConSesion<T>(
  ruta: string,
  cuerpo: object | undefined,
  accion: Accion,
  esValida: (r: T) => boolean,
  senal?: AbortSignal,
  metodo: Metodo = 'POST',
): Promise<T> {
  await inicioEnCurso;
  const token = leerToken();
  if (!token) throw new ErrorDeServidor(`Para ${accion.nombre}, vuelve a ingresar con tu cuenta de docente.`, 401);

  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers: {
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: senal,
    });
  } catch {
    if (senal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    throw new ErrorDeServidor('No hay conexión con el servidor.', 0);
  }

  if (respuesta.status === 401) {
    guardarToken(null);
    throw new ErrorDeServidor('Tu sesión con el servidor venció. Vuelve a ingresar.', 401);
  }
  if (!respuesta.ok) {
    const { message, errors } = ((await respuesta.json().catch(() => null)) ?? {}) as {
      message?: string;
      errors?: Record<string, string[]>;
    };
    const primero = errors ? Object.values(errors).flat()[0] : undefined;
    const propio = CON_MENSAJE_PROPIO.has(respuesta.status) ? (primero ?? message) : undefined;
    const porEstado: Record<number, string> = {
      403: `Tu cuenta no puede ${accion.nombre}: es solo para ${accion.soloPara ?? 'docentes'}.`,
      429: accion.demasiado,
    };
    const generico = respuesta.status >= 500 ? 'El servidor tuvo un problema. Intenta de nuevo.' : accion.fallo;
    throw new ErrorDeServidor(porEstado[respuesta.status] ?? propio ?? generico, respuesta.status);
  }

  if (respuesta.status === 204) return undefined as T;
  // Sin proxy (p. ej. un servidor estático), /api devuelve el index.html con 200: no es una respuesta de la API.
  const datos = (await respuesta.json().catch(() => null)) as T | null;
  if (senal?.aborted) throw new DOMException('Cancelado', 'AbortError');
  if (datos === null || !esValida(datos)) {
    throw new ErrorDeServidor('El servidor no respondió como se esperaba. Revisa que esté encendido.', 502);
  }
  return datos;
}

/** Pide al servidor el audio de un texto con la voz del proyecto. */
export const generarAudio = (texto: string) =>
  pedirConSesion<AudioGenerado>(
    '/audio',
    { texto },
    {
      nombre: 'generar audio',
      fallo: 'No se pudo generar el audio.',
      demasiado: 'Se pidieron muchos audios seguidos. Espera un minuto y vuelve a intentar.',
    },
    (a) => Boolean(a.url),
  );

export interface BorradorDeCuento {
  titulo: string;
  descripcion: string;
  /** Una por página. */
  frases: string[];
}

export interface PedidoDeCuento {
  tema: string;
  nivel: 'A' | 'B';
  paginas: number;
  /** Palabras para practicar (máximo 6). Solo palabras: nunca el nombre ni el id de un niño. */
  palabras?: string[];
}

/** Indica si el error es de una petición cancelada a propósito (no es un fallo que mostrar). */
export const fueCancelada = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/**
 * Pide a la IA del servidor un borrador de cuento. Es solo texto: la docente lo revisa antes de guardarlo.
 * Con `senal` se puede cancelar: la petición se corta y se lanza un AbortError (ver `fueCancelada`).
 */
export const generarCuentoConIa = (pedido: PedidoDeCuento, senal?: AbortSignal) =>
  pedirConSesion<BorradorDeCuento>(
    '/cuentos/generar',
    pedido,
    {
      nombre: 'crear el cuento',
      fallo: 'No se pudo crear el cuento.',
      demasiado: 'Se pidieron muchos cuentos seguidos. Espera un minuto y vuelve a intentar.',
    },
    (c) => Array.isArray(c.frases) && c.frases.length > 0,
    senal,
  );

/**
 * Avisa al servidor que se viene un cuento con IA, para que cargue el modelo mientras la docente escribe.
 * No espera nada, no manda datos y no avisa de fallos: sin servidor o sin sesión simplemente no hace nada.
 */
export const calentarIaDeCuentos = (): void => {
  const token = leerToken();
  if (!token) return;
  fetch(`${BASE}/cuentos/calentar`, {
    method: 'POST',
    keepalive: true,
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
};

const DEMASIADO = 'Demasiados intentos. Espera un minuto y vuelve a intentar.';

/** Cambia la contraseña de la cuenta que tiene la sesión abierta. */
export const cambiarClave = (actual: string, nueva: string, confirmacion: string): Promise<void> =>
  pedirConSesion<void>(
    '/auth/cambiar-clave',
    { actual, nueva, nueva_confirmation: confirmacion },
    { nombre: 'cambiar la contraseña', fallo: 'No se pudo cambiar la contraseña.', demasiado: DEMASIADO, soloPara: 'el personal' },
    () => true,
  );

export interface UsuarioAdministrado extends UsuarioDelServidor {
  activo: boolean;
}

export interface UsuarioConClave {
  usuario: UsuarioAdministrado;
  /** Contraseña temporal: el servidor la entrega una sola vez. */
  clave: string;
}

const aAdministrado = (u: UsuarioCrudo): UsuarioAdministrado => ({ ...aUsuario(u), activo: u.activo !== false });

const conClave = ({ usuario, clave }: { usuario: UsuarioCrudo; clave: string }): UsuarioConClave => ({
  usuario: aAdministrado(usuario),
  clave,
});

const accionDeCuentas = (nombre: string, fallo: string): Accion => ({ nombre, fallo, demasiado: DEMASIADO, soloPara: 'administración' });

/** Solo administración: todas las cuentas del personal. */
export const listarUsuarios = async (): Promise<UsuarioAdministrado[]> => {
  const lista = await pedirConSesion<UsuarioCrudo[]>(
    '/usuarios',
    undefined,
    accionDeCuentas('ver las cuentas', 'No se pudieron cargar las cuentas.'),
    Array.isArray,
    undefined,
    'GET',
  );
  return lista.map(aAdministrado);
};

/** Solo administración: crea una cuenta de docente o revisor con una contraseña temporal. */
export const crearUsuario = async (datos: { nombre: string; email: string; rol: 'docente' | 'revisor' }): Promise<UsuarioConClave> =>
  conClave(
    await pedirConSesion<{ usuario: UsuarioCrudo; clave: string }>(
      '/usuarios',
      datos,
      accionDeCuentas('crear cuentas', 'No se pudo crear la cuenta.'),
      (r) => Boolean(r.usuario && r.clave),
    ),
  );

/** Solo administración: genera una contraseña temporal nueva para la cuenta. */
export const restablecerClave = async (id: string): Promise<UsuarioConClave> =>
  conClave(
    await pedirConSesion<{ usuario: UsuarioCrudo; clave: string }>(
      `/usuarios/${encodeURIComponent(id)}/restablecer-clave`,
      {},
      accionDeCuentas('restablecer contraseñas', 'No se pudo restablecer la contraseña.'),
      (r) => Boolean(r.usuario && r.clave),
    ),
  );

/** Solo administración: activa o desactiva una cuenta. */
export const cambiarActivo = async (id: string, activo: boolean): Promise<UsuarioAdministrado> =>
  aAdministrado(
    await pedirConSesion<UsuarioCrudo>(
      `/usuarios/${encodeURIComponent(id)}`,
      { activo },
      accionDeCuentas('cambiar cuentas', 'No se pudo cambiar la cuenta.'),
      (u) => Boolean(u.id),
      undefined,
      'PATCH',
    ),
  );

// --- Estudiantes del curso (datos mínimos: nombre e inicial del apellido) ---

export interface EstudianteDelServidor {
  id: string;
  curso_id: string;
  nombre: string;
  inicial_apellido: string | null;
  tema_visual: 'suave' | 'alto-contraste' | 'calida' | 'monocromatica';
  personaje: string | null;
  activo: boolean;
  /** Fecha de alta (ISO). */
  creado: string | null;
}

const accionDeEstudiantes = (nombre: string, fallo: string): Accion => ({ nombre, fallo, demasiado: DEMASIADO, soloPara: 'docentes' });

/** Estudiantes que la cuenta puede ver (la docente, los de sus cursos): activos o dados de baja, de un curso o de todos. */
export const listarEstudiantes = (filtro: { cursoId?: string; estado?: 'activos' | 'bajas' } = {}): Promise<EstudianteDelServidor[]> =>
  pedirConSesion<EstudianteDelServidor[]>(
    `/estudiantes?${new URLSearchParams({ ...(filtro.cursoId ? { curso_id: filtro.cursoId } : {}), ...(filtro.estado ? { estado: filtro.estado } : {}) })}`,
    undefined,
    accionDeEstudiantes('ver los estudiantes', 'No se pudieron cargar los estudiantes.'),
    Array.isArray,
    undefined,
    'GET',
  );

/** Agrega un estudiante al curso de la docente. */
export const crearEstudiante = (datos: { nombre: string; inicial_apellido?: string; curso_id?: string }): Promise<EstudianteDelServidor> =>
  pedirConSesion<EstudianteDelServidor>(
    '/estudiantes',
    datos,
    accionDeEstudiantes('agregar estudiantes', 'No se pudo agregar al estudiante.'),
    (e) => Boolean(e.id),
  );

/** Da de baja (o reactiva) a un estudiante. No se borra: su historial queda. */
export const cambiarEstadoEstudiante = (id: string, activo: boolean): Promise<EstudianteDelServidor> =>
  pedirConSesion<EstudianteDelServidor>(
    `/estudiantes/${encodeURIComponent(id)}`,
    { activo },
    accionDeEstudiantes(activo ? 'reactivar estudiantes' : 'dar de baja estudiantes', 'No se pudo guardar el cambio.'),
    (e) => Boolean(e.id),
    undefined,
    'PATCH',
  );

// --- Cursos, periodos (semestres) y fechas importantes ---

export interface CursoDelServidor {
  id: string;
  nombre: string;
  anio: number;
  docente: { id: string; nombre: string } | null;
  estudiantes_activos: number;
}

export interface PeriodoDelServidor {
  id: string;
  curso_id: string;
  nombre: string;
  /** AAAA-MM-DD */
  inicio: string;
  /** AAAA-MM-DD */
  fin: string;
  cerrado: boolean;
  /** Hasta cuándo se puede deshacer el cierre (ISO); null si no se puede. */
  reabrible_hasta?: string | null;
}

export interface FechaDelServidor {
  id: string;
  curso_id: string;
  /** AAAA-MM-DD */
  fecha: string;
  titulo: string;
}

export interface CalendarioDelServidor {
  periodos: PeriodoDelServidor[];
  fechas: FechaDelServidor[];
}

const accionDeCursos = (nombre: string, fallo: string): Accion => ({ nombre, fallo, demasiado: DEMASIADO, soloPara: 'docentes' });

export const listarCursos = (): Promise<CursoDelServidor[]> =>
  pedirConSesion<CursoDelServidor[]>('/cursos', undefined, accionDeCursos('ver los cursos', 'No se pudieron cargar los cursos.'), Array.isArray, undefined, 'GET');

export const crearCurso = (datos: { nombre: string; anio: number }): Promise<CursoDelServidor> =>
  pedirConSesion<CursoDelServidor>('/cursos', datos, accionDeCursos('crear cursos', 'No se pudo crear el curso.'), (c) => Boolean(c.id));

export const obtenerCalendario = (cursoId: string): Promise<CalendarioDelServidor> =>
  pedirConSesion<CalendarioDelServidor>(
    `/cursos/${encodeURIComponent(cursoId)}/calendario`,
    undefined,
    accionDeCursos('ver el calendario', 'No se pudo cargar el calendario.'),
    (c) => Array.isArray(c.periodos) && Array.isArray(c.fechas),
    undefined,
    'GET',
  );

export const crearPeriodo = (cursoId: string, datos: { nombre: string; inicio: string; fin: string }): Promise<PeriodoDelServidor> =>
  pedirConSesion<PeriodoDelServidor>(
    `/cursos/${encodeURIComponent(cursoId)}/periodos`,
    datos,
    accionDeCursos('definir el semestre', 'No se pudo guardar el semestre.'),
    (p) => Boolean(p.id),
  );

/** Cerrar y reabrir piden la contraseña de quien lo hace; `salen` son quienes quedan de baja. */
export const cerrarPeriodo = (periodoId: string, salen: string[], clave: string): Promise<{ periodo: PeriodoDelServidor; bajas: number }> =>
  pedirConSesion<{ periodo: PeriodoDelServidor; bajas: number }>(
    `/periodos/${encodeURIComponent(periodoId)}/cerrar`,
    { salen, clave },
    accionDeCursos('cerrar el semestre', 'No se pudo cerrar el semestre.'),
    (r) => Boolean(r.periodo),
  );

export const reabrirPeriodo = (periodoId: string, clave: string): Promise<{ periodo: PeriodoDelServidor; vuelven: number }> =>
  pedirConSesion<{ periodo: PeriodoDelServidor; vuelven: number }>(
    `/periodos/${encodeURIComponent(periodoId)}/reabrir`,
    { clave },
    accionDeCursos('deshacer el cierre', 'No se pudo deshacer el cierre.'),
    (r) => Boolean(r.periodo),
  );

export const crearFecha = (cursoId: string, datos: { fecha: string; titulo: string }): Promise<FechaDelServidor> =>
  pedirConSesion<FechaDelServidor>(
    `/cursos/${encodeURIComponent(cursoId)}/fechas`,
    datos,
    accionDeCursos('agregar fechas', 'No se pudo guardar la fecha.'),
    (f) => Boolean(f.id),
  );

export const borrarFecha = (fechaId: string): Promise<void> =>
  pedirConSesion<void>(
    `/fechas/${encodeURIComponent(fechaId)}`,
    undefined,
    accionDeCursos('quitar fechas', 'No se pudo quitar la fecha.'),
    () => true,
    undefined,
    'DELETE',
  );
