/**
 * Datos del panel docente que viven en el servidor: tarjetas de acceso, tareas, actividad e informes de los niños,
 * tablero de comunicación y catálogo de pictogramas. Usa la sesión de la docente (ver `pedirConSesion`) y trae
 * hooks de React Query, con claves por curso y por estudiante, que se invalidan al cambiar algo.
 */
import { keepPreviousData, QueryClient, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { ErrorDeServidor, listarEstudiantes, pedirConSesion } from '@/api/servidor';
import type { Pictograma } from '@/types';

const BASE = '/api/v1';
const DEMASIADO = 'Demasiados intentos. Espera un minuto y vuelve a intentar.';

const accion = (nombre: string, fallo: string, soloPara = 'docentes') => ({ nombre, fallo, demasiado: DEMASIADO, soloPara });
const ruta = (id: string) => encodeURIComponent(id);

/** Un solo cliente para el panel: se pone en `AdminLayout`. Sin reintentos automáticos: el error se muestra y se reintenta a mano. */
export const clienteDeConsultas = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 } },
});

export const mensajeDeError = (e: unknown, respaldo: string): string => (e instanceof Error && e.message ? e.message : respaldo);

// --- Tarjetas de acceso ---

/** El código se entrega UNA sola vez; generar uno nuevo revoca el anterior y las sesiones abiertas del niño. */
export const generarCodigo = async (estudianteId: string): Promise<string> => {
  const r = await pedirConSesion<{ codigo: string }>(
    `/estudiantes/${ruta(estudianteId)}/codigo`,
    {},
    accion('generar tarjetas', 'No se pudo generar el código.'),
    (c) => typeof c.codigo === 'string' && c.codigo.length > 0,
  );
  return r.codigo;
};

// --- Tareas ---

export type EstadoDeTareaServidor = 'hecha' | 'pendiente' | 'atrasada';

export interface TareaDelServidor {
  id: string;
  curso_id: string;
  /** Id del cuento en la app (clave_app ?? id): el mismo que usan los cuentos de este navegador. */
  cuento: string;
  titulo: string;
  para_todo_el_curso: boolean;
  /** AAAA-MM-DD */
  limite: string | null;
  nota: string | null;
  creada_at: string;
  estudiantes: { id: string; estado: EstadoDeTareaServidor }[];
}

export interface DatosDeTarea {
  cuento: string;
  para_todo_el_curso: boolean;
  estudiante_ids?: string[];
  limite?: string;
  nota?: string;
}

export const listarTareas = (cursoId: string): Promise<TareaDelServidor[]> =>
  pedirConSesion<TareaDelServidor[]>(
    `/cursos/${ruta(cursoId)}/tareas`,
    undefined,
    accion('ver las tareas', 'No se pudieron cargar las tareas.'),
    Array.isArray,
    undefined,
    'GET',
  );

export const crearTarea = (cursoId: string, datos: DatosDeTarea): Promise<TareaDelServidor> =>
  pedirConSesion<TareaDelServidor>(
    `/cursos/${ruta(cursoId)}/tareas`,
    datos,
    accion('asignar tareas', 'No se pudo asignar la tarea.'),
    (t) => Boolean(t.id),
  );

export const borrarTarea = (tareaId: string): Promise<void> =>
  pedirConSesion<void>(`/tareas/${ruta(tareaId)}`, undefined, accion('quitar tareas', 'No se pudo quitar la tarea.'), () => true, undefined, 'DELETE');

// --- Actividad de un niño ---

export interface ProgresoDelServidor {
  /** Id del cuento en la app. */
  cuento: string;
  titulo: string;
  completado: boolean;
  pagina_actual: number | null;
  ultimo_acceso_at: string;
}

export interface IngresoDelServidor {
  id: string;
  lugar: 'liceo' | 'casa';
  inicio_at: string;
  fin_at: string | null;
}

interface EventoDelServidor {
  id: string;
  ingreso_id: string | null;
  lugar: 'liceo' | 'casa';
  ocurrido_at: string;
}

export interface LecturaDelServidor extends EventoDelServidor {
  cuento: string;
  titulo: string;
  pagina_hasta: number | null;
  palabras_escuchadas: number;
}

export interface JuegoDelServidor extends EventoDelServidor {
  cuento: string;
  titulo: string;
  aciertos: number;
  total: number;
  descanso: boolean;
  dificiles: string[];
}

export type EmocionDeCalma = 'enojado' | 'triste' | 'asustado' | 'cansado' | 'nervioso' | 'bien';

export interface CalmaDelServidor extends EventoDelServidor {
  /** Cómo dijo sentirse al entrar (con caritas); null si no quiso decirlo o es un registro antiguo. */
  emocion?: EmocionDeCalma | null;
  /** Desde qué pantalla pidió calma (lectura, actividades, menu, tablero…). */
  origen?: string | null;
  animo: 'peor' | 'igual' | 'mejor' | null;
  segundos: number;
  actividades: string[];
}

export interface UsoDeTableroDelServidor extends EventoDelServidor {
  pictogramas: string[];
  palabras: string[];
}

export interface ActividadDelServidor {
  desde: string;
  progresos: ProgresoDelServidor[];
  ingresos: IngresoDelServidor[];
  lecturas: LecturaDelServidor[];
  juegos: JuegoDelServidor[];
  calma: CalmaDelServidor[];
  tablero: UsoDeTableroDelServidor[];
}

/** AAAA-MM-DD (hora local) de hace `dias` días. */
export const fechaDeHace = (dias: number, ahora = new Date()): string => {
  const d = new Date(ahora);
  d.setDate(d.getDate() - dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export interface DibujoDelServidor {
  id: string;
  /** ISO de cuándo lo hizo. */
  creado: string;
  /** Imagen como data URL. */
  imagen: string;
}

/** Dibujos por página: cada imagen pesa mucho, el servidor nunca los manda todos. */
export const DIBUJOS_POR_PAGINA = 12;

/** Una página de dibujos, el más nuevo primero; `antes` = id del último de la página anterior. */
export const obtenerDibujos = (estudianteId: string, antes?: string): Promise<DibujoDelServidor[]> =>
  pedirConSesion<DibujoDelServidor[]>(
    `/estudiantes/${ruta(estudianteId)}/dibujos?limite=${DIBUJOS_POR_PAGINA}${antes ? `&antes=${encodeURIComponent(antes)}` : ''}`,
    undefined,
    accion('ver los dibujos', 'No se pudieron cargar los dibujos del estudiante.'),
    Array.isArray,
    undefined,
    'GET',
  );

export const obtenerActividad = (estudianteId: string, desde?: string): Promise<ActividadDelServidor> =>
  pedirConSesion<ActividadDelServidor>(
    `/estudiantes/${ruta(estudianteId)}/actividad${desde ? `?${new URLSearchParams({ desde })}` : ''}`,
    undefined,
    accion('ver la actividad', 'No se pudo cargar la actividad del estudiante.'),
    (a) => Array.isArray(a.progresos) && Array.isArray(a.juegos),
    undefined,
    'GET',
  );

// --- Resumen del curso ---

export interface FilaDeResumen {
  estudiante_id: string;
  nombre: string;
  inicial_apellido: string | null;
  ultimo_ingreso_at: string | null;
  lugar_ultimo: 'liceo' | 'casa' | null;
  ultima_actividad_at: string | null;
  /** En los últimos `dias`. */
  cuentos_completados: number;
  cuentos_completados_total: number;
  nivel_mas_alto: string | null;
  lecturas: number;
  palabras_escuchadas: number;
  juegos: { sesiones: number; aciertos: number; total: number };
  momentos_calma: number;
  usos_tablero: number;
  /** Siete valores, de hace 6 días a hoy. */
  semana: boolean[];
  palabras_dificiles: string[];
  tareas_atrasadas: number;
}

export interface ResumenDelServidor {
  dias: number;
  desde: string;
  semana: string[];
  estudiantes: FilaDeResumen[];
  cuentos_por_dia: { fecha: string; valor: number }[];
  pictogramas_mas_usados: { pictograma: string; palabra: string; usos: number }[];
}

export const obtenerResumen = (cursoId: string, dias = 7): Promise<ResumenDelServidor> =>
  pedirConSesion<ResumenDelServidor>(
    `/cursos/${ruta(cursoId)}/resumen?${new URLSearchParams({ dias: String(dias) })}`,
    undefined,
    accion('ver el resumen del curso', 'No se pudo cargar el resumen del curso.'),
    (r) => Array.isArray(r.estudiantes),
    undefined,
    'GET',
  );

// --- Tablero de comunicación (árbol del servidor) ---

export interface CeldaDelServidor {
  /** Desde 1, sin repetir dentro del mismo tablero o carpeta. */
  orden: number;
  tipo: 'palabra' | 'carpeta';
  /** Clave del pictograma (obligatoria en una palabra). */
  pictograma?: string | null;
  /** Solo en respuestas: la dirección de la imagen ya resuelta. */
  imagen?: string | null;
  texto_mostrado: string;
  texto_hablado?: string | null;
  /** Clave de la categoría. */
  categoria: string;
  /** Solo en palabras del tablero principal. */
  es_nucleo?: boolean;
  audio_path?: string | null;
  /** Obligatorio si hay `audio_path`. */
  audio_texto?: string | null;
  carpeta?: CarpetaDelServidor | null;
}

export interface CarpetaDelServidor {
  nombre: string;
  volver_al_elegir: boolean;
  /** Solo palabras. */
  celdas: CeldaDelServidor[];
}

export interface TableroDelServidor {
  id?: string | number | null;
  nombre: string;
  /** Solo en respuestas: `true` si lo que llegó es la plantilla (el niño aún no tiene tablero propio). */
  es_plantilla?: boolean;
  volver_al_elegir: boolean;
  actualizado_at?: string | null;
  celdas: CeldaDelServidor[];
}

/** Lo que se envía al guardar: sin los campos que solo existen en respuestas. */
export type TableroParaGuardar = Omit<TableroDelServidor, 'id' | 'es_plantilla' | 'actualizado_at'>;

const esTablero = (t: TableroDelServidor) => Array.isArray(t.celdas);

export const obtenerTableroDelNino = (estudianteId: string): Promise<TableroDelServidor> =>
  pedirConSesion<TableroDelServidor>(
    `/estudiantes/${ruta(estudianteId)}/tablero`,
    undefined,
    accion('ver el tablero', 'No se pudo cargar el tablero.'),
    esTablero,
    undefined,
    'GET',
  );

export const guardarTableroDelNino = (estudianteId: string, tablero: TableroParaGuardar): Promise<TableroDelServidor> =>
  pedirConSesion<TableroDelServidor>(
    `/estudiantes/${ruta(estudianteId)}/tablero`,
    tablero,
    accion('guardar el tablero', 'No se pudo guardar el tablero.'),
    esTablero,
    undefined,
    'PUT',
  );

/** Vuelve a la plantilla: borra el tablero propio del niño. */
export const restablecerTableroDelNino = (estudianteId: string): Promise<void> =>
  pedirConSesion<void>(
    `/estudiantes/${ruta(estudianteId)}/tablero`,
    undefined,
    accion('restablecer el tablero', 'No se pudo volver a la plantilla.'),
    () => true,
    undefined,
    'DELETE',
  );

export const obtenerPlantillaDeTablero = (): Promise<TableroDelServidor> =>
  pedirConSesion<TableroDelServidor>(
    '/tableros/plantilla',
    undefined,
    accion('ver la plantilla', 'No se pudo cargar la plantilla.'),
    esTablero,
    undefined,
    'GET',
  );

export const guardarPlantillaDeTablero = (tablero: TableroParaGuardar): Promise<TableroDelServidor> =>
  pedirConSesion<TableroDelServidor>(
    '/tableros/plantilla',
    tablero,
    accion('cambiar la plantilla', 'No se pudo guardar la plantilla.', 'administración'),
    esTablero,
    undefined,
    'PUT',
  );

const CAMPOS: Record<string, string> = {
  nombre: 'el nombre',
  texto_mostrado: 'el texto que se ve',
  texto_hablado: 'el texto que se dice',
  pictograma: 'el dibujo',
  categoria: 'la categoría',
  es_nucleo: 'la marca «siempre a la vista» (solo vale para palabras del tablero principal)',
  audio_path: 'el audio',
  audio_texto: 'el texto del audio',
  orden: 'el orden',
  tipo: 'el tipo',
  volver_al_elegir: 'la opción de volver al tablero principal',
  celdas: 'las celdas (máximo 60 en total y 12 carpetas)',
  carpeta: 'la carpeta',
};

/**
 * Traduce un error 422 del servidor, que nombra el campo con una clave como `celdas.2.carpeta.celdas.1.es_nucleo`,
 * a una frase que diga qué palabra o carpeta del tablero revisar.
 */
export function explicarErrorDeTablero(mensaje: string, tablero?: TableroParaGuardar): string {
  const m = mensaje.match(/celdas\.(\d+)(?:\.carpeta(?:\.celdas\.(\d+))?)?(?:\.([a-z_]+))?/);
  if (!m) return mensaje;
  const celda = tablero?.celdas[Number(m[1])];
  const dentro = m[2] === undefined ? undefined : celda?.carpeta?.celdas[Number(m[2])];
  const campo = m[3] ? (CAMPOS[m[3]] ?? m[3]) : 'una celda';
  const donde = dentro
    ? `la palabra «${dentro.texto_mostrado}» de la carpeta «${celda?.texto_mostrado ?? ''}»`
    : m[2] !== undefined
      ? `la palabra ${Number(m[2]) + 1} de la carpeta ${celda ? `«${celda.texto_mostrado}»` : Number(m[1]) + 1}`
      : celda
        ? `«${celda.texto_mostrado}»`
        : `la celda ${Number(m[1]) + 1}`;
  return `No se pudo guardar el tablero: revisa ${campo} de ${donde}.`;
}

/** Guarda el tablero y, si el servidor lo rechaza con una explicación, la da en lenguaje claro. */
const traducirRechazo = async <T>(guardar: Promise<T>, tablero: TableroParaGuardar): Promise<T> => {
  try {
    return await guardar;
  } catch (e) {
    if (e instanceof ErrorDeServidor && e.estado === 422) throw new ErrorDeServidor(explicarErrorDeTablero(e.message, tablero), 422);
    throw e;
  }
};

// --- Pictogramas ---

export interface PictogramaDelServidor {
  /** clave_app ?? id: el id con que el tablero y los cuentos lo nombran. */
  ref: string;
  palabra: string;
  categoria: string;
  imagen: string;
  alt_text: string | null;
  audio: string | null;
  origen: 'app' | 'propio' | 'foto' | 'arasaac' | string;
}

export interface DatosDePictograma {
  palabra: string;
  categoria: string;
  /** Dirección de la app o de ARASAAC, o una imagen `data:image` en base64 (hasta 300 KB). */
  imagen: string;
  /** Obligatorio: la descripción de la imagen para quien no la ve. */
  alt_text: string;
  origen: 'propio' | 'foto' | 'arasaac';
  arasaac_id?: number;
}

export const listarPictogramasDelServidor = (filtro: { categoria?: string; q?: string } = {}): Promise<PictogramaDelServidor[]> => {
  const params = new URLSearchParams({ ...(filtro.categoria ? { categoria: filtro.categoria } : {}), ...(filtro.q ? { q: filtro.q } : {}) });
  return pedirConSesion<PictogramaDelServidor[]>(
    `/pictogramas${params.size > 0 ? `?${params}` : ''}`,
    undefined,
    accion('ver los pictogramas', 'No se pudieron cargar los pictogramas.'),
    Array.isArray,
    undefined,
    'GET',
  );
};

export const crearPictogramaEnServidor = (datos: DatosDePictograma): Promise<PictogramaDelServidor> =>
  pedirConSesion<PictogramaDelServidor>(
    '/pictogramas',
    datos,
    accion('crear pictogramas', 'No se pudo guardar el dibujo.'),
    (p) => Boolean(p.ref),
  );

/** El pictograma del servidor con la forma que usa el editor del tablero. */
export const aPictograma = (p: PictogramaDelServidor): Pictograma => ({
  id: p.ref,
  palabra: p.palabra,
  categoria: p.categoria,
  imagenUrl: p.imagen,
  ...(p.audio ? { audioUrl: p.audio } : {}),
  esFotoReal: p.origen === 'foto',
});

// --- Niveles (públicos) ---

export interface NivelDelServidor {
  id?: string | number;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  orden?: number;
}

export async function listarNivelesDelServidor(): Promise<NivelDelServidor[]> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}/niveles`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ErrorDeServidor('No hay conexión con el servidor.', 0);
  }
  if (!respuesta.ok) throw new ErrorDeServidor('No se pudieron cargar los niveles.', respuesta.status);
  // Sin proxy, /api devuelve el index.html con 200: no es JSON.
  const datos = (await respuesta.json().catch(() => null)) as NivelDelServidor[] | { data?: NivelDelServidor[] } | null;
  const lista = Array.isArray(datos) ? datos : datos?.data;
  if (!Array.isArray(lista)) throw new ErrorDeServidor('El servidor no respondió como se esperaba. Revisa que esté encendido.', 502);
  return lista;
}

// --- Pausas, conducta y reconocimientos de un niño ---

export interface PausasDelServidor {
  /** ISO hasta cuándo no ve la tienda; null = sin pausa. */
  tienda: string | null;
  juegos: string | null;
}

export type SeccionPausable = keyof PausasDelServidor;

/** Pausa la sección por `minutos` (5 a 1440) o la quita con null. Solo viajan las secciones indicadas. */
export const guardarPausas = (estudianteId: string, cambios: Partial<Record<SeccionPausable, number | null>>): Promise<PausasDelServidor> =>
  pedirConSesion<PausasDelServidor>(
    `/estudiantes/${ruta(estudianteId)}/pausas`,
    cambios,
    accion('pausar secciones', 'No se pudo guardar la pausa.'),
    (p) => typeof p === 'object' && p !== null && 'tienda' in p && 'juegos' in p,
    undefined,
    'PUT',
  );

/** Pausas vigentes de un niño: vienen en el listado de estudiantes. */
export const obtenerPausas = async (estudianteId: string): Promise<PausasDelServidor> => {
  const estudiante = (await listarEstudiantes()).find((e) => e.id === estudianteId);
  if (!estudiante) throw new ErrorDeServidor('No se encontró al estudiante en el servidor.', 404);
  return { tienda: estudiante.pausas?.tienda ?? null, juegos: estudiante.pausas?.juegos ?? null };
};

export interface RegistroDeConducta {
  id: string;
  /** ISO de cuándo ocurrió. */
  ocurrido_at: string;
  que_paso: string;
  que_ayudo: string | null;
  autor: string | null;
  /** True si la cuenta que consulta lo escribió: solo así puede borrarlo. */
  propio: boolean;
}

export interface DatosDeConducta {
  ocurrido_at: string;
  que_paso: string;
  que_ayudo?: string | null;
}

export const listarConducta = (estudianteId: string): Promise<RegistroDeConducta[]> =>
  pedirConSesion<RegistroDeConducta[]>(
    `/estudiantes/${ruta(estudianteId)}/conducta`,
    undefined,
    accion('ver el registro de conducta', 'No se pudo cargar el registro.'),
    Array.isArray,
    undefined,
    'GET',
  );

export const crearConducta = (estudianteId: string, datos: DatosDeConducta): Promise<RegistroDeConducta> =>
  pedirConSesion<RegistroDeConducta>(
    `/estudiantes/${ruta(estudianteId)}/conducta`,
    datos,
    accion('guardar el registro de conducta', 'No se pudo guardar el registro.'),
    (r) => Boolean(r.id),
  );

export const borrarConducta = (id: string): Promise<void> =>
  pedirConSesion<void>(`/conducta/${ruta(id)}`, undefined, accion('borrar el registro', 'No se pudo borrar el registro.', 'quien lo escribió'), () => true, undefined, 'DELETE');

export interface Reconocimiento {
  id: string;
  monedas: number;
  motivo: string | null;
  /** ISO de cuándo se dio. */
  creado: string;
  autor: string | null;
  propio: boolean;
}

export const listarReconocimientos = (estudianteId: string): Promise<Reconocimiento[]> =>
  pedirConSesion<Reconocimiento[]>(
    `/estudiantes/${ruta(estudianteId)}/reconocimientos`,
    undefined,
    accion('ver los reconocimientos', 'No se pudieron cargar los reconocimientos.'),
    Array.isArray,
    undefined,
    'GET',
  );

export const crearReconocimiento = (estudianteId: string, datos: { monedas: number; motivo?: string | null }): Promise<Reconocimiento> =>
  pedirConSesion<Reconocimiento>(
    `/estudiantes/${ruta(estudianteId)}/reconocimientos`,
    datos,
    accion('dar un reconocimiento', 'No se pudo dar el reconocimiento.'),
    (r) => Boolean(r.id),
  );

export const deshacerReconocimiento = (id: string): Promise<void> =>
  pedirConSesion<void>(`/reconocimientos/${ruta(id)}`, undefined, accion('deshacer el reconocimiento', 'No se pudo deshacer el reconocimiento.', 'quien lo dio'), () => true, undefined, 'DELETE');

// --- Hooks de React Query ---

export const claves = {
  tareas: (cursoId: string) => ['docente', 'tareas', cursoId] as const,
  actividad: (estudianteId: string, desde?: string) => ['docente', 'actividad', estudianteId, desde ?? null] as const,
  dibujos: (estudianteId: string) => ['docente', 'dibujos', estudianteId] as const,
  pausas: (estudianteId: string) => ['docente', 'pausas', estudianteId] as const,
  conducta: (estudianteId: string) => ['docente', 'conducta', estudianteId] as const,
  reconocimientos: (estudianteId: string) => ['docente', 'reconocimientos', estudianteId] as const,
  resumen: (cursoId: string, dias: number) => ['docente', 'resumen', cursoId, dias] as const,
  resumenes: (cursoId: string) => ['docente', 'resumen', cursoId] as const,
  tableroDelNino: (estudianteId: string) => ['docente', 'tablero', 'nino', estudianteId] as const,
  plantilla: () => ['docente', 'tablero', 'plantilla'] as const,
  pictogramas: (categoria?: string, q?: string) => ['docente', 'pictogramas', categoria ?? null, q ?? null] as const,
  todosLosPictogramas: () => ['docente', 'pictogramas'] as const,
  niveles: () => ['docente', 'niveles'] as const,
};

/** Genera el código de la tarjeta de un niño (una sola vez visible). No guarda nada en este navegador. */
export const useGenerarCodigo = () => useMutation({ mutationFn: (estudianteId: string) => generarCodigo(estudianteId) });

export const useTareasDelCurso = (cursoId: string | null) =>
  useQuery({ queryKey: claves.tareas(cursoId ?? ''), queryFn: () => listarTareas(cursoId as string), enabled: Boolean(cursoId) });

export const useCrearTarea = (cursoId: string | null) => {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (datos: DatosDeTarea) => crearTarea(cursoId as string, datos),
    onSuccess: () => {
      if (!cursoId) return;
      void cliente.invalidateQueries({ queryKey: claves.tareas(cursoId) });
      void cliente.invalidateQueries({ queryKey: claves.resumenes(cursoId) });
    },
  });
};

export const useBorrarTarea = (cursoId: string | null) => {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (tareaId: string) => borrarTarea(tareaId),
    onSuccess: () => {
      if (!cursoId) return;
      void cliente.invalidateQueries({ queryKey: claves.tareas(cursoId) });
      void cliente.invalidateQueries({ queryKey: claves.resumenes(cursoId) });
    },
  });
};

export const useActividadDeEstudiante = (estudianteId: string | null, desde?: string) =>
  useQuery({
    queryKey: claves.actividad(estudianteId ?? '', desde),
    queryFn: () => obtenerActividad(estudianteId as string, desde),
    enabled: Boolean(estudianteId),
  });

/** Dibujos del niño por páginas: `data.pages` en orden; hay más mientras la última vino llena. */
export const useDibujosDeEstudiante = (estudianteId: string | null) =>
  useInfiniteQuery({
    queryKey: claves.dibujos(estudianteId ?? ''),
    queryFn: ({ pageParam }) => obtenerDibujos(estudianteId as string, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (ultima) => (ultima.length < DIBUJOS_POR_PAGINA ? undefined : ultima[ultima.length - 1]?.id),
    enabled: Boolean(estudianteId),
  });

const combinarActividades = (resultados: UseQueryResult<ActividadDelServidor>[]) => ({
  /** En el mismo orden que los ids; `undefined` mientras ese niño no llega. */
  datos: resultados.map((r) => r.data),
  cargando: resultados.some((r) => r.isPending && r.fetchStatus !== 'idle'),
  error: (resultados.find((r) => r.error)?.error as Error | undefined) ?? null,
});

/** La actividad de varios niños a la vez (una petición por niño): para lo que mira a todo el curso. */
export const useActividadesDeEstudiantes = (ids: string[], desde?: string, habilitado = true) =>
  useQueries({
    queries: ids.map((id) => ({
      queryKey: claves.actividad(id, desde),
      queryFn: () => obtenerActividad(id, desde),
      enabled: habilitado,
    })),
    combine: combinarActividades,
  });

export const useResumenDelCurso = (cursoId: string | null, dias = 7) =>
  useQuery({ queryKey: claves.resumen(cursoId ?? '', dias), queryFn: () => obtenerResumen(cursoId as string, dias), enabled: Boolean(cursoId) });

/**
 * El tablero que se edita. Se pide una vez y no se vuelve a pedir solo: lo que la docente va cambiando vive en el
 * editor, y una respuesta nueva a mitad de una edición se la pisaría.
 */
const OPCIONES_DE_TABLERO = { staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

export const useTableroDelNino = (estudianteId: string | null) =>
  useQuery({
    queryKey: claves.tableroDelNino(estudianteId ?? ''),
    queryFn: () => obtenerTableroDelNino(estudianteId as string),
    enabled: Boolean(estudianteId),
    ...OPCIONES_DE_TABLERO,
  });

export const useTableroPlantilla = (habilitado = true) =>
  useQuery({ queryKey: claves.plantilla(), queryFn: obtenerPlantillaDeTablero, enabled: habilitado, ...OPCIONES_DE_TABLERO });

export const useGuardarTablero = () => {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({ estudianteId, tablero }: { estudianteId: string | null; tablero: TableroParaGuardar }) =>
      traducirRechazo(estudianteId ? guardarTableroDelNino(estudianteId, tablero) : guardarPlantillaDeTablero(tablero), tablero),
    onSuccess: (_r, { estudianteId }) => {
      // Quien abra el tablero después ve lo guardado; el editor abierto no se toca.
      void cliente.invalidateQueries({ queryKey: estudianteId ? claves.tableroDelNino(estudianteId) : claves.plantilla(), refetchType: 'none' });
    },
  });
};

export const useRestablecerTablero = () => {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (estudianteId: string) => restablecerTableroDelNino(estudianteId),
    onSuccess: (_r, estudianteId) => cliente.invalidateQueries({ queryKey: claves.tableroDelNino(estudianteId) }),
  });
};

export const usePictogramasDelServidor = (filtro: { categoria?: string; q?: string } = {}) =>
  useQuery({
    queryKey: claves.pictogramas(filtro.categoria, filtro.q),
    queryFn: () => listarPictogramasDelServidor(filtro),
    placeholderData: keepPreviousData,
  });

export const useCrearPictograma = () => {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (datos: DatosDePictograma) => crearPictogramaEnServidor(datos),
    onSuccess: () => cliente.invalidateQueries({ queryKey: claves.todosLosPictogramas() }),
  });
};

export const useNivelesDelServidor = () => useQuery({ queryKey: claves.niveles(), queryFn: listarNivelesDelServidor, staleTime: 5 * 60_000 });

export const usePausasDeEstudiante = (estudianteId: string | null) =>
  useQuery({ queryKey: claves.pausas(estudianteId ?? ''), queryFn: () => obtenerPausas(estudianteId as string), enabled: Boolean(estudianteId) });

export const useConductaDeEstudiante = (estudianteId: string | null) =>
  useQuery({ queryKey: claves.conducta(estudianteId ?? ''), queryFn: () => listarConducta(estudianteId as string), enabled: Boolean(estudianteId) });

export const useReconocimientosDeEstudiante = (estudianteId: string | null) =>
  useQuery({ queryKey: claves.reconocimientos(estudianteId ?? ''), queryFn: () => listarReconocimientos(estudianteId as string), enabled: Boolean(estudianteId) });
