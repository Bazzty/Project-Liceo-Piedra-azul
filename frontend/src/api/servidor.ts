/**
 * Cliente de la API del servidor (Laravel). Es opcional: sin servidor la app sigue funcionando con sus datos
 * locales, y solo las funciones que lo necesitan (como generar audio) avisan que no hay conexión.
 * El token vive en sessionStorage: se borra al cerrar la pestaña y vence a las 12 horas.
 */
import type { CuentoPagina, PasoAgenda, Tema } from '@/types';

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

export type RolDeUsuario = 'admin' | 'docente';

export interface UsuarioDelServidor {
  id: string;
  nombre: string;
  email: string;
  rol: RolDeUsuario;
  debeCambiarClave: boolean;
  revisaCuentos: boolean;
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
  revisa_cuentos?: boolean;
  curso_ids?: string[];
  /** Al desactivar: cursos que quedaron sin ninguna docente activa. */
  cursos_sin_docente?: string[];
}

const aUsuario = (u: UsuarioCrudo): UsuarioDelServidor => ({
  id: String(u.id),
  nombre: u.nombre,
  email: u.email,
  rol: u.rol,
  debeCambiarClave: Boolean(u.debe_cambiar_clave),
  revisaCuentos: Boolean(u.revisa_cuentos),
});

/** Hay un token guardado en esta pestaña (puede estar vencido: solo el servidor lo sabe). */
export const haySesionGuardada = (): boolean => leerToken() !== null;

/** Quien escucha cuando el servidor dice que el token ya no vale (vencido, revocado o cuenta desactivada). */
let alVencer: (() => void) | null = null;
export const alVencerLaSesion = (fn: (() => void) | null) => {
  alVencer = fn;
};

const sesionVencida = () => {
  guardarToken(null);
  alVencer?.();
};

export type ResultadoDeRetomar = { ok: true; usuario: UsuarioDelServidor } | { ok: false; motivo: 'sin-sesion' | 'sin-conexion' };

/**
 * Al recargar la página, pregunta al servidor de quién es el token guardado en esta pestaña.
 * Si el token ya no vale, lo borra. Sin conexión lo conserva: la docente puede reintentar sin volver a ingresar.
 */
export async function retomarSesionDelServidor(): Promise<ResultadoDeRetomar> {
  const token = leerToken();
  if (!token) return { ok: false, motivo: 'sin-sesion' };
  const turno = turnoDeSesion;
  try {
    const respuesta = await fetch(`${BASE}/user`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
    if (turno !== turnoDeSesion) return { ok: false, motivo: 'sin-sesion' };
    if (respuesta.status === 401) {
      guardarToken(null);
      return { ok: false, motivo: 'sin-sesion' };
    }
    if (!respuesta.ok) return { ok: false, motivo: 'sin-conexion' };
    const datos = (await respuesta.json().catch(() => null)) as UsuarioCrudo | null;
    if (!datos?.id || !datos.rol) return { ok: false, motivo: 'sin-conexion' };
    return { ok: true, usuario: aUsuario(datos) };
  } catch {
    return { ok: false, motivo: 'sin-conexion' };
  }
}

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

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Hace una petición con la sesión de la docente. Laravel responde en inglés a un 403 o 429, así que no se muestra tal cual. */
export async function pedirConSesion<T>(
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
    sesionVencida();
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
  /** Cursos asignados (solo docentes: el admin ve todos). */
  cursoIds: string[];
  /** Solo al desactivar: cursos que quedaron sin ninguna docente activa. */
  cursosSinDocente?: string[];
}

export interface UsuarioConClave {
  usuario: UsuarioAdministrado;
  /** Contraseña temporal: el servidor la entrega una sola vez. */
  clave: string;
}

const aAdministrado = (u: UsuarioCrudo): UsuarioAdministrado => ({
  ...aUsuario(u),
  activo: u.activo !== false,
  cursoIds: u.curso_ids ?? [],
  ...(u.cursos_sin_docente?.length ? { cursosSinDocente: u.cursos_sin_docente } : {}),
});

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

/** Solo administración: crea una cuenta de docente (con o sin permiso para revisar cuentos) con una contraseña temporal. */
export const crearUsuario = async (datos: { nombre: string; email: string; revisaCuentos: boolean }): Promise<UsuarioConClave> =>
  conClave(
    await pedirConSesion<{ usuario: UsuarioCrudo; clave: string }>(
      '/usuarios',
      { nombre: datos.nombre, email: datos.email, rol: 'docente', revisa_cuentos: datos.revisaCuentos },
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

/** Solo administración: da o quita a una docente el permiso de revisar cuentos. */
/** Solo administración: deja a una docente activa con exactamente estos cursos. Avisa qué cursos quedaron sin nadie. */
export const asignarCursos = async (id: string, cursoIds: string[]): Promise<{ usuario: UsuarioAdministrado; cursosSinDocente: string[] }> => {
  const r = await pedirConSesion<UsuarioCrudo & { cursos_sin_docente?: string[] }>(
    `/usuarios/${encodeURIComponent(id)}/cursos`,
    { curso_ids: cursoIds },
    accionDeCuentas('asignar cursos', 'No se pudieron guardar los cursos.'),
    (u) => Boolean(u.id),
    undefined,
    'PUT',
  );
  return { usuario: aAdministrado(r), cursosSinDocente: r.cursos_sin_docente ?? [] };
};

export const cambiarPermisoRevision = async (id: string, revisaCuentos: boolean): Promise<UsuarioAdministrado> =>
  aAdministrado(
    await pedirConSesion<UsuarioCrudo>(
      `/usuarios/${encodeURIComponent(id)}`,
      { revisa_cuentos: revisaCuentos },
      accionDeCuentas('cambiar cuentas', 'No se pudo cambiar el permiso.'),
      (u) => Boolean(u.id),
      undefined,
      'PATCH',
    ),
  );

// --- Estudiantes del curso (datos mínimos: nombre e inicial del apellido) ---

export type ActividadDeCalmaId = 'respirar' | 'burbujas' | 'luciernagas' | 'dibujar' | 'sonidos';

/** Qué actividades de la zona de calma ve el niño y cuál se le sugiere primero. */
export interface ConfigDeCalma {
  actividades: ActividadDeCalmaId[];
  sugerida: ActividadDeCalmaId | null;
}

export interface EstudianteDelServidor {
  id: string;
  curso_id: string;
  nombre: string;
  inicial_apellido: string | null;
  tema_visual: 'suave' | 'alto-contraste' | 'calida' | 'monocromatica';
  personaje: string | null;
  voz: string | null;
  /** Observaciones de la docente: solo las ve el personal del liceo. */
  nota_docente: string | null;
  apoyos: Partial<Record<'vozLenta' | 'sinMovimiento' | 'barrido' | 'pocasOpciones', { activo: boolean; motivo: string | null; desde: string | null }>>;
  /** Zona de calma de este niño: null o ausente = todas las actividades. */
  calma?: ConfigDeCalma | null;
  /** Agenda "Primero – Después" del niño: null o ausente = la de siempre. */
  agenda?: [PasoAgenda, PasoAgenda] | null;
  /** Pausas de la docente: hasta cuándo (ISO) el niño no ve la tienda o los juegos; null = sin pausa. */
  pausas?: { tienda: string | null; juegos: string | null } | null;
  activo: boolean;
  /** Unidades de «Leer» abiertas en el curso del estudiante. */
  unidades_abiertas?: string[];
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

/** Cambios de los ajustes propios del niño que la docente guarda en el servidor. */
export interface AjustesParaServidor {
  tema_visual?: EstudianteDelServidor['tema_visual'];
  personaje?: string | null;
  voz?: string | null;
  nota_docente?: string | null;
  apoyos?: { apoyo: string; activo: boolean; motivo?: string; desde?: string }[];
  /** null = todas las actividades. */
  calma?: ConfigDeCalma | null;
  /** null = la agenda de siempre. */
  agenda?: [PasoAgenda, PasoAgenda] | null;
}

/** Guarda color, personaje, voz, nota y apoyos de un estudiante. Devuelve cómo quedó. */
export const guardarAjustesEnServidor = (id: string, cambios: AjustesParaServidor): Promise<EstudianteDelServidor> =>
  pedirConSesion<EstudianteDelServidor>(
    `/estudiantes/${encodeURIComponent(id)}`,
    cambios,
    accionDeEstudiantes('guardar los ajustes del estudiante', 'No se pudieron guardar los ajustes.'),
    (e) => Boolean(e.id),
    undefined,
    'PATCH',
  );

/**
 * Borra para siempre los datos de un niño dado de baja (petición del apoderado): solo admin, con su contraseña.
 * Queda una fila vacía, sin nombre, que la auditoría necesita.
 */
export const anonimizarEstudiante = (id: string, clave: string): Promise<void> =>
  pedirConSesion<void>(
    `/estudiantes/${encodeURIComponent(id)}/datos`,
    { clave },
    { nombre: 'borrar los datos de un estudiante', fallo: 'No se pudieron borrar los datos.', demasiado: DEMASIADO, soloPara: 'administradores' },
    () => true,
    undefined,
    'DELETE',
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
  /** Docentes asignadas al curso. */
  docentes?: { id: string; nombre: string }[];
  estudiantes_activos: number;
  /** Unidades de «Leer» abiertas para el curso (ids 'u1'…'u5'). */
  unidades_abiertas?: string[];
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
  /** HH:MM, o null si es para todo el día. */
  hora: string | null;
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

/** Abre o cierra unidades de «Leer» para todo el curso (siempre queda al menos una abierta). */
export const cambiarUnidadesAbiertas = (cursoId: string, unidades: string[]): Promise<CursoDelServidor> =>
  pedirConSesion<CursoDelServidor>(
    `/cursos/${encodeURIComponent(cursoId)}/unidades`,
    { unidades },
    accionDeCursos('cambiar las unidades', 'No se pudieron guardar las unidades.'),
    (c) => Boolean(c.id),
    undefined,
    'PATCH',
  );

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

/** Corrige el nombre o las fechas de un semestre que aún no se cierra. */
export const editarPeriodo = (periodoId: string, datos: { nombre: string; inicio: string; fin: string }): Promise<PeriodoDelServidor> =>
  pedirConSesion<PeriodoDelServidor>(
    `/periodos/${encodeURIComponent(periodoId)}`,
    datos,
    accionDeCursos('editar el semestre', 'No se pudo guardar el semestre.'),
    (p) => Boolean(p.id),
    undefined,
    'PATCH',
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

export const crearFecha = (cursoId: string, datos: { fecha: string; hora?: string | null; titulo: string }): Promise<FechaDelServidor> =>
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

// --- Cuentos (los de las docentes viven en el servidor; pasan por revisión antes de llegar a los niños) ---

export interface CuentoDelServidor {
  id: string;
  /** Id que el cuento tenía en la app (solo los que ella incluye); null en los creados por docentes. */
  clave_app?: string | null;
  nivel_codigo: string;
  tipo: 'cuento' | 'actividad';
  /** Temas del cuento; puede faltar en respuestas de un servidor anterior. */
  temas?: Tema[];
  titulo: string;
  descripcion: string | null;
  orden: number | null;
  estado: 'borrador' | 'en_revision' | 'publicado' | 'archivado';
  contenido: { paginas: CuentoPagina[]; portadaUrl?: string };
  /** No viene en la lista pública de cuentos publicados. */
  autor?: { id: string; nombre: string } | null;
  comentario_revision?: string | null;
  creado: string;
  actualizado: string;
}

export interface DatosDeCuentoParaServidor {
  nivel_codigo: string;
  tipo?: 'cuento' | 'actividad';
  /** Ids de los temas (de 0 a 3). */
  temas?: string[];
  titulo: string;
  descripcion?: string;
  orden?: number;
  contenido: { paginas: CuentoPagina[]; portadaUrl?: string };
}

const accionDeCuentos = (nombre: string, fallo: string): Accion => ({ nombre, fallo, demasiado: DEMASIADO, soloPara: 'docentes' });

const esCuento = (c: CuentoDelServidor) => Boolean(c.id);

/** Los temas con que se agrupan cuentos y actividades. */
export const listarTemas = (): Promise<Tema[]> =>
  pedirConSesion<Tema[]>('/temas', undefined, accionDeCuentos('ver los temas', 'No se pudieron cargar los temas.'), Array.isArray, undefined, 'GET');

const rutaDeCuento = (id: string, sufijo = '') => `/cuentos/${encodeURIComponent(id)}${sufijo}`;

/** Los cuentos que la cuenta puede ver: los suyos, los publicados y (si revisa) los que esperan revisión. */
export const listarCuentosDelServidor = (): Promise<CuentoDelServidor[]> =>
  pedirConSesion<CuentoDelServidor[]>(
    '/cuentos',
    undefined,
    accionDeCuentos('ver los cuentos', 'No se pudieron cargar los cuentos.'),
    Array.isArray,
    undefined,
    'GET',
  );

export const crearCuentoEnServidor = (datos: DatosDeCuentoParaServidor): Promise<CuentoDelServidor> =>
  pedirConSesion<CuentoDelServidor>('/cuentos', datos, accionDeCuentos('crear cuentos', 'No se pudo guardar el cuento.'), esCuento);

export const editarCuentoEnServidor = (id: string, datos: Partial<DatosDeCuentoParaServidor>): Promise<CuentoDelServidor> =>
  pedirConSesion<CuentoDelServidor>(
    rutaDeCuento(id),
    datos,
    accionDeCuentos('editar el cuento', 'No se pudo guardar el cuento.'),
    esCuento,
    undefined,
    'PATCH',
  );

export const borrarCuentoEnServidor = (id: string): Promise<void> =>
  pedirConSesion<void>(
    rutaDeCuento(id),
    undefined,
    accionDeCuentos('eliminar el cuento', 'No se pudo eliminar el cuento.'),
    () => true,
    undefined,
    'DELETE',
  );

export const enviarCuentoARevision = (id: string): Promise<CuentoDelServidor> =>
  pedirConSesion<CuentoDelServidor>(
    rutaDeCuento(id, '/enviar'),
    {},
    accionDeCuentos('enviar el cuento a revisión', 'No se pudo enviar el cuento a revisión.'),
    esCuento,
  );

export const aprobarCuento = (id: string): Promise<CuentoDelServidor> =>
  pedirConSesion<CuentoDelServidor>(
    rutaDeCuento(id, '/aprobar'),
    {},
    { ...accionDeCuentos('aprobar el cuento', 'No se pudo aprobar el cuento.'), soloPara: 'quien revisa cuentos (y no su autora)' },
    esCuento,
  );

export const devolverCuento = (id: string, observacion: string): Promise<CuentoDelServidor> =>
  pedirConSesion<CuentoDelServidor>(
    rutaDeCuento(id, '/devolver'),
    { observacion },
    { ...accionDeCuentos('devolver el cuento', 'No se pudo devolver el cuento.'), soloPara: 'quien revisa cuentos (y no su autora)' },
    esCuento,
  );

/** Un cuento publicado vuelve a borrador para poder editarlo (deja de verse para los niños hasta que se apruebe de nuevo). */
export const reabrirEdicionCuento = (id: string): Promise<CuentoDelServidor> =>
  pedirConSesion<CuentoDelServidor>(
    rutaDeCuento(id, '/editar'),
    {},
    accionDeCuentos('volver a editar el cuento', 'No se pudo volver a editar el cuento.'),
    esCuento,
  );

/**
 * Los cuentos publicados, sin sesión: son los que ven los niños en las tablets. No lleva token, así que no pasa
 * por `pedirConSesion`. Sin conexión (o sin servidor) lanza un error y la app sigue con lo que ya tiene guardado.
 */
export async function listarCuentosPublicados(): Promise<CuentoDelServidor[]> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}/cuentos/publicados`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ErrorDeServidor('No hay conexión con el servidor.', 0);
  }
  if (!respuesta.ok) throw new ErrorDeServidor('No se pudieron cargar los cuentos.', respuesta.status);
  // Sin proxy, /api devuelve el index.html con 200: no es JSON.
  const datos = (await respuesta.json().catch(() => null)) as CuentoDelServidor[] | { data?: CuentoDelServidor[] } | null;
  const lista = Array.isArray(datos) ? datos : datos?.data;
  if (!Array.isArray(lista)) throw new ErrorDeServidor('El servidor no respondió como se esperaba. Revisa que esté encendido.', 502);
  return lista;
}

// --- Cobertura curricular ---

export interface EjeDelServidor {
  id: string;
  eje: string;
  oa: string | null;
  texto: string;
  verificado: boolean;
  /** Códigos de nivel (A–E). */
  niveles: string[];
  /** Claves de los juegos (escucha, lee, …). */
  juegos: string[];
  actualizado: string | null;
}

export type CambiosDeEje = Partial<Pick<EjeDelServidor, 'eje' | 'oa' | 'texto' | 'verificado' | 'niveles' | 'juegos'>>;

const accionDeCurriculo = (nombre: string, fallo: string): Accion => ({
  nombre,
  fallo,
  demasiado: DEMASIADO,
  soloPara: 'la administración y las docentes con permiso de revisión',
});

export const listarEjesCurriculares = (): Promise<EjeDelServidor[]> =>
  pedirConSesion<EjeDelServidor[]>(
    '/curriculo',
    undefined,
    accionDeCurriculo('ver la cobertura curricular', 'No se pudo cargar la cobertura curricular.'),
    Array.isArray,
    undefined,
    'GET',
  );

export const editarEjeCurricular = (id: string, cambios: CambiosDeEje): Promise<EjeDelServidor> =>
  pedirConSesion<EjeDelServidor>(
    `/curriculo/${encodeURIComponent(id)}`,
    cambios,
    accionDeCurriculo('editar la cobertura curricular', 'No se pudo guardar el cambio.'),
    (e) => Boolean(e.id),
    undefined,
    'PATCH',
  );
