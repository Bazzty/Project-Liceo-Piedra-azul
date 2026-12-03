/**
 * Cliente de la API para el niño. Usa SU token (el de alumno), que se guarda en localStorage para sobrevivir a una
 * recarga en la tablet y nunca se mezcla con el de la docente (sessionStorage, ver `servidor.ts`).
 *
 * Este archivo no importa nada de `servidor.ts` ni del store de sesión: así no hay ciclos y el niño no carga
 * el código del panel. Quien necesite reaccionar a un token vencido se registra con `alVencerLaSesionDelAlumno`.
 */

import type { CalmaDelAlumno, OsitoDelAlumno, PasoAgenda } from '@/types';

const BASE = '/api/v1';
const CLAVE_SESION_ALUMNO = 'alumno.sesion';

export type LugarDeIngreso = 'casa' | 'aula';

// --- Sesión guardada del niño ---

export interface SesionGuardada {
  token: string;
  ingresoId: string;
  estudianteId: string;
  lugar: LugarDeIngreso;
}

export const leerSesionAlumno = (): SesionGuardada | null => {
  try {
    const crudo = localStorage.getItem(CLAVE_SESION_ALUMNO);
    if (!crudo) return null;
    const s = JSON.parse(crudo) as Partial<SesionGuardada> | null;
    if (!s?.token || !s.estudianteId) return null;
    return { token: s.token, ingresoId: s.ingresoId ?? '', estudianteId: s.estudianteId, lugar: s.lugar === 'aula' ? 'aula' : 'casa' };
  } catch {
    return null;
  }
};

export const guardarSesionAlumno = (sesion: SesionGuardada): void => {
  try {
    localStorage.setItem(CLAVE_SESION_ALUMNO, JSON.stringify(sesion));
  } catch {
    // Sin almacenamiento: la sesión vale solo mientras la página siga abierta.
  }
};

export const borrarSesionAlumno = (): void => {
  try {
    localStorage.removeItem(CLAVE_SESION_ALUMNO);
  } catch {
    // Nada que borrar.
  }
};

/** Quien escucha cuando el servidor dice que el token del niño ya no vale (vencido o revocado). */
let alVencer: (() => void) | null = null;
export const alVencerLaSesionDelAlumno = (fn: (() => void) | null) => {
  alVencer = fn;
};

// --- Tipos de la API ---

export interface EstudianteAlumno {
  id: string;
  nombre: string;
  inicial_apellido: string | null;
  curso_id: string | null;
  tema_visual: string;
  personaje: string | null;
  voz?: string | null;
  /** Color, ropa y compras del osito (null = aún sin tocar la tienda). */
  osito?: OsitoDelAlumno | null;
  /** Actividades de calma que le dejó la docente y la sugerida (null = todas, sin sugerencia). */
  calma?: CalmaDelAlumno | null;
  /** Agenda "Primero – Después" que dejó la docente (null = la de siempre). */
  agenda?: [PasoAgenda, PasoAgenda] | null;
  /** Opciones en pausa que dejó la docente: hasta esa hora no se ven (null = sin pausa). */
  pausas?: { tienda: string | null; juegos: string | null } | null;
  /** Solo los apoyos activos, como banderas: el niño nunca recibe motivos ni notas. */
  apoyos?: Partial<Record<'vozLenta' | 'sinMovimiento' | 'barrido' | 'pocasOpciones', boolean>>;
}

export interface IngresoDelAlumno {
  token: string;
  ingresoId: string;
  estudiante: EstudianteAlumno;
  /** Dónde entró, según la red (el servidor lo decide por la IP del liceo). */
  lugar: LugarDeIngreso;
}

export type ResultadoDeLogin =
  | ({ ok: true } & IngresoDelAlumno)
  | { ok: false; motivo: 'codigo' | 'demasiados' | 'sin-conexion' }
  | { ok: false; motivo: 'pausa'; segundos: number };

export interface YoDelAlumno {
  estudiante: EstudianteAlumno;
  ingreso_id: string;
  lugar: string;
}

export interface ProgresoDelServidor {
  cuento: string;
  completado: boolean;
  pagina_actual: number | null;
  ultimo_acceso_at: string;
}

export interface TareaDelServidor {
  id: string;
  cuento: string;
  titulo: string;
  limite: string | null;
  nota: string | null;
  hecha: boolean;
}

/** Monedas extra que le dio su profesora. */
export interface ReconocimientoDelServidor {
  id: string;
  monedas: number;
  creado: string;
}

export interface CeldaDelServidor {
  orden: number;
  tipo: 'palabra' | 'carpeta';
  pictograma: string | null;
  imagen: string | null;
  texto_mostrado: string;
  texto_hablado: string | null;
  categoria: string;
  es_nucleo: boolean;
  audio_path: string | null;
  audio_texto: string | null;
  carpeta?: { nombre: string | null; volver_al_elegir: boolean; celdas: CeldaDelServidor[] };
}

export interface TableroDelServidor {
  id: string;
  nombre: string;
  es_plantilla: boolean;
  volver_al_elegir: boolean;
  actualizado_at: string | null;
  celdas: CeldaDelServidor[];
}

export interface CuerpoDeRegistros {
  progresos?: { cuento: string; pagina_actual?: number; completado: boolean; ultimo_acceso_at: string }[];
  lecturas?: { id: string; cuento: string; pagina_hasta: number; palabras_escuchadas: number; ocurrido_at: string; ingreso_id?: string }[];
  juegos?: { id: string; cuento: string; aciertos: number; total: number; descanso: boolean; dificiles?: string[]; ocurrido_at: string; ingreso_id?: string }[];
  calma?: { id: string; animo?: 'peor' | 'igual' | 'mejor'; emocion?: string; origen?: string; segundos: number; actividades?: string[]; ocurrido_at: string; ingreso_id?: string }[];
  tablero?: { id: string; pictogramas: string[]; ocurrido_at: string; ingreso_id?: string }[];
}

export interface RechazoDeRegistro {
  tipo: string;
  id?: string;
  cuento?: string;
  motivo: string;
}

export interface RespuestaDeRegistros {
  aceptados: number;
  /** Objetos con motivo, o solo los ids rechazados (según la versión del servidor). */
  rechazados: (RechazoDeRegistro | string)[];
}

// --- Petición base ---

/** `estado` 0 = no hubo respuesta (sin red, o el servidor devolvió algo que no es la API). */
interface Respuesta<T> {
  estado: number;
  datos: T | null;
}

interface Opciones {
  metodo?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  cuerpo?: object;
  /** Token a usar (el del niño o el de la docente). */
  token?: string | null;
  /** Si es el token del niño y el servidor lo rechaza (401), se limpia su sesión. */
  esDelAlumno?: boolean;
  /** Para cancelar desde fuera; se combina con el tiempo máximo. */
  signal?: AbortSignal;
}

/** Sin respuesta en este tiempo, la petición se cancela y cuenta como «sin conexión» (así no se cuelga la cola ni el login). */
export const TIEMPO_MAXIMO_MS = 10_000;

async function pedir<T>(ruta: string, { metodo = 'GET', cuerpo, token, esDelAlumno = true, signal }: Opciones = {}): Promise<Respuesta<T>> {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  const cancelar = () => control.abort();
  if (signal?.aborted) control.abort();
  else signal?.addEventListener('abort', cancelar, { once: true });
  try {
    return await pedirConSenal<T>(ruta, { metodo, cuerpo, token, esDelAlumno }, control.signal);
  } finally {
    clearTimeout(temporizador);
    signal?.removeEventListener('abort', cancelar);
  }
}

async function pedirConSenal<T>(
  ruta: string,
  { metodo = 'GET', cuerpo, token, esDelAlumno = true }: Opciones,
  senal: AbortSignal,
): Promise<Respuesta<T>> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers: {
        Accept: 'application/json',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: senal,
    });
  } catch {
    return { estado: 0, datos: null };
  }
  if (respuesta.status === 401 && esDelAlumno && token && token === leerSesionAlumno()?.token) {
    borrarSesionAlumno();
    alVencer?.();
  }
  if (respuesta.status === 204) return { estado: 204, datos: null };
  // Sin proxy, /api devuelve el index.html con 200: no es JSON ni respuesta de la API.
  const datos = (await respuesta.json().catch(() => null)) as T | null;
  if (respuesta.ok && datos === null) return { estado: 0, datos: null };
  return { estado: respuesta.status, datos };
}

const tokenDelAlumno = () => leerSesionAlumno()?.token ?? null;

const esIngreso = (d: unknown): d is { token: string; ingreso_id: string; estudiante: EstudianteAlumno } => {
  const x = d as { token?: unknown; ingreso_id?: unknown; estudiante?: { id?: unknown } } | null;
  return typeof x?.token === 'string' && !!x.estudiante?.id && x.ingreso_id !== undefined;
};

const aIngreso = (d: { token: string; ingreso_id: string; estudiante: EstudianteAlumno; lugar?: unknown }): IngresoDelAlumno => ({
  token: d.token,
  ingresoId: String(d.ingreso_id),
  estudiante: { ...d.estudiante, id: String(d.estudiante.id) },
  lugar: d.lugar === 'liceo' ? 'aula' : 'casa',
});

// --- Entrar ---

/** El niño entra con el código de 6 dígitos de su tarjeta. */
export async function loginConCodigo(codigo: string): Promise<ResultadoDeLogin> {
  const r = await pedir<unknown>('/alumno/login', { metodo: 'POST', cuerpo: { codigo }, esDelAlumno: false });
  if (r.estado === 200 || r.estado === 201) {
    return esIngreso(r.datos) ? { ok: true, ...aIngreso(r.datos) } : { ok: false, motivo: 'sin-conexion' };
  }
  if (r.estado === 422) return { ok: false, motivo: 'codigo' };
  if (r.estado === 423) {
    const segundos = Number((r.datos as { segundos?: unknown } | null)?.segundos);
    return { ok: false, motivo: 'pausa', segundos: Number.isFinite(segundos) && segundos > 0 ? Math.ceil(segundos) : 30 };
  }
  if (r.estado === 429) return { ok: false, motivo: 'demasiados' };
  return { ok: false, motivo: 'sin-conexion' };
}

// --- Con el token del niño ---

/** Guarda el osito del niño en el servidor (para verlo en otra tablet). `false` si no se pudo guardar. */
export async function guardarOsito(token: string, osito: OsitoDelAlumno): Promise<boolean> {
  const r = await pedir<unknown>('/alumno/osito', { metodo: 'PUT', cuerpo: osito, token });
  return r.estado >= 200 && r.estado < 300;
}

export type ResultadoDeLectura<T> = { ok: true; datos: T } | { ok: false; sinSesion: boolean };

async function leerDelAlumno<T>(ruta: string, esValido: (d: T) => boolean): Promise<ResultadoDeLectura<T>> {
  const token = tokenDelAlumno();
  if (!token) return { ok: false, sinSesion: true };
  const r = await pedir<T>(ruta, { token });
  if (r.estado === 200 && r.datos !== null && esValido(r.datos)) return { ok: true, datos: r.datos };
  return { ok: false, sinSesion: r.estado === 401 };
}

export const yo = () => leerDelAlumno<YoDelAlumno>('/alumno/yo', (d) => !!d.estudiante?.id);
export const progresos = () => leerDelAlumno<ProgresoDelServidor[]>('/alumno/progresos', Array.isArray);
export const tareas = () => leerDelAlumno<TareaDelServidor[]>('/alumno/tareas', Array.isArray);
export const reconocimientos = () => leerDelAlumno<ReconocimientoDelServidor[]>('/alumno/reconocimientos', Array.isArray);
export const tablero = () => leerDelAlumno<TableroDelServidor>('/alumno/tablero', (d) => Array.isArray(d.celdas));

/** Cierra el ingreso del niño en el servidor (revoca su token). Sin conexión no se insiste: el token vence solo. */
export async function salir(token: string | null = tokenDelAlumno()): Promise<void> {
  if (!token) return;
  await pedir<unknown>('/alumno/salir', { metodo: 'POST', token });
}

export type ResultadoDeEnvio =
  | { ok: true; respuesta: RespuestaDeRegistros }
  /** `sinSesion`: 401, el token ya no vale. `definitivo`: 400/422, reintentar no ayuda. */
  | { ok: false; estado: number; sinSesion: boolean; definitivo: boolean };

/** Manda un lote de registros con el token indicado (cada pendiente guarda el suyo). */
export async function enviarRegistros(token: string, cuerpo: CuerpoDeRegistros): Promise<ResultadoDeEnvio> {
  const r = await pedir<RespuestaDeRegistros>('/alumno/registros', { metodo: 'POST', cuerpo, token });
  if (r.estado === 200 || r.estado === 201) {
    const d = r.datos;
    return { ok: true, respuesta: { aceptados: Number(d?.aceptados ?? 0), rechazados: Array.isArray(d?.rechazados) ? d.rechazados : [] } };
  }
  // Solo un 400/422 dice que el contenido está mal y reintentar no ayuda; 403/404/405 pueden ser del servidor o de despliegue.
  const definitivo = r.estado === 400 || r.estado === 422;
  return { ok: false, estado: r.estado, sinSesion: r.estado === 401, definitivo };
}

// --- Dibujos del niño ---

export interface DibujoDelServidor {
  id: string;
  creado: string;
  /** data:image/webp;base64,... */
  imagen: string;
}

export type ResultadoDeGuardarDibujo =
  | { ok: true; dibujo: DibujoDelServidor }
  /** `definitivo`: 400/413/422, reintentar no ayuda. Sin eso (sin red, 5xx, 401) conviene reintentar más tarde. */
  | { ok: false; definitivo: boolean; sinSesion?: boolean };

/** Sube un dibujo (webp en base64). El id es un ULID: reenviarlo no lo duplica. */
export async function guardarDibujo(id: string, imagen: string, token: string | null = tokenDelAlumno()): Promise<ResultadoDeGuardarDibujo> {
  if (!token) return { ok: false, definitivo: false };
  const r = await pedir<DibujoDelServidor>('/alumno/dibujos', { metodo: 'POST', cuerpo: { id, imagen }, token });
  if ((r.estado === 200 || r.estado === 201) && r.datos?.id) return { ok: true, dibujo: r.datos };
  return { ok: false, definitivo: r.estado === 400 || r.estado === 413 || r.estado === 422, ...(r.estado === 401 ? { sinSesion: true } : {}) };
}

/** Dibujos que trae cada página (el servidor manda de a pocos: cada imagen pesa mucho). */
export const DIBUJOS_POR_PAGINA = 12;

/** Una página de dibujos del niño, el más nuevo primero; `antes` = id del último de la página anterior. */
export const dibujos = (antes?: string) =>
  leerDelAlumno<DibujoDelServidor[]>(
    `/alumno/dibujos?limite=${DIBUJOS_POR_PAGINA}${antes ? `&antes=${encodeURIComponent(antes)}` : ''}`,
    Array.isArray,
  );

/** Borra un dibujo del niño. `true` también si ya no existía (404). */
export async function borrarDibujo(id: string): Promise<boolean> {
  const token = tokenDelAlumno();
  if (!token) return false;
  const r = await pedir<unknown>(`/alumno/dibujos/${encodeURIComponent(id)}`, { metodo: 'DELETE', token });
  return (r.estado >= 200 && r.estado < 300) || r.estado === 404;
}
