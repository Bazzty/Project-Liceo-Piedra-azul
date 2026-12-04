// Voces disponibles (mismas opciones que usePlayerStore)
export type VozId = 'catalina-cl';

/** Ajustes de apoyo que la docente del PIE deja configurados para un niño. */
export type ApoyoId = 'vozLenta' | 'sinMovimiento' | 'barrido' | 'pocasOpciones' | 'sinTienda';

// Tienda del osito: el color y la ropa que el niño compra con las monedas que gana leyendo
export type OsitoColorId = 'celeste' | 'cafe' | 'rosado' | 'verde' | 'miel';
export type GorroId = 'lana' | 'gorra';
export type LentesId = 'redondos' | 'estrella';
export type PoleraId = 'estrella' | 'rayas';
export type ZapatillasId = 'roja' | 'azul';

/** Cómo se ve el osito de un niño: su color y lo que lleva puesto (sin prenda = undefined). */
export interface LookOsito {
  color: OsitoColorId;
  gorro?: GorroId;
  lentes?: LentesId;
  polera?: PoleraId;
  zapatillas?: ZapatillasId;
}

/** El osito de un niño: lo que lleva puesto y los artículos que ya compró (ids de ARTICULOS_TIENDA). */
export interface OsitoDelAlumno {
  look: LookOsito;
  compradas: string[];
}

export interface Apoyo {
  activo: boolean;
  /** Por qué se usa este apoyo con este niño (queda en su ficha). */
  motivo?: string;
  /** Desde cuándo (ISO). */
  desde?: string;
}

/** Pasos de la agenda "Primero – Después" del menú del niño. */
export type PasoAgenda = 'leer' | 'hablar' | 'estrellas';

/** Agenda que deja la docente si el niño no tiene una propia. */
export const AGENDA_POR_DEFECTO: [PasoAgenda, PasoAgenda] = ['leer', 'hablar'];

// 1. Perfil del Estudiante
export interface Alumno {
  id?: string;
  nombre: string;
  apellido: string;
  avatarUrl?: string;
  temaId: string;
  personajeId?: string;
  vozId?: VozId; // Voz asignada por el docente (si no existe, se usa la voz por defecto)
  notaDocente?: string; // Observaciones de la docente (visibles solo para el personal del liceo)
  apoyos?: Partial<Record<ApoyoId, Apoyo>>; // Apoyos del PIE: se aplican solos cuando el niño entra
  osito?: OsitoDelAlumno; // Color y ropa del osito, comprados en la tienda con sus monedas
  calma?: CalmaDelAlumno | null; // Actividades de calma permitidas y la sugerida (null o sin valor = todas)
  agenda?: [PasoAgenda, PasoAgenda] | null; // Agenda "Primero – Después" que dejó la docente (null = la de siempre)
  pausas?: { tienda: string | null; juegos: string | null } | null; // Opciones en pausa hasta esa hora (la docente las pone; null = sin pausa)
  fechaCreacion: string;
  unidadesAbiertas?: string[]; // Copiado del curso (ids 'u1'…'u5'); sin valor = todo abierto
}

// 2. Niveles de Aprendizaje Pedagógico (Vocales, Consonantes M, L, S, etc.)
export interface Nivel {
	id: string; // ej: 'nivel-a', 'nivel-b'
	codigo: string; // 'A', 'B', 'C'
	nombre: string;
	descripcion: string;
	orden: number;
}

// 3. Catálogo de Pictogramas (ARASAAC / Fotos Reales)
export interface Pictograma {
	id?: string;
	palabra: string;
	/** Las del catálogo: basicas, necesidades, emociones, personas, acciones u objetos. Abierta porque la docente crea dibujos propios. */
	categoria: string;
	imagenUrl: string;
	audioUrl?: string;
	esFotoReal: boolean;
}

// 3b. Tablero de comunicación editable (estilo Asterics Grid)
/** Colores que puede elegir el profesor: salen de los temas, así conservan el contraste y el bajo estímulo. */
export type ColorTablero = 'aprender' | 'hablar' | 'colores' | 'logros' | 'alerta' | 'info';

export interface CategoriaTablero {
	id: string;
	nombre: string;
	color: ColorTablero;
	orden: number;
}

export type TipoCelda = 'palabra' | 'carpeta';

/** Una celda dice una palabra o abre otro tablero (carpeta). */
export interface CeldaTablero {
	id: string;
	tipo: TipoCelda;
	/** Pictograma de la palabra (en una carpeta, dibujo opcional). */
	pictogramaId?: string;
	textoMostrado: string;
	/** Lo que se dice si es distinto de lo que se muestra («Agua» → «Quiero agua»). */
	textoHablado?: string;
	categoriaId: string;
	/** Solo carpetas: el tablero que abre. */
	destinoTableroId?: string;
	/** Palabra núcleo: se ve siempre, también dentro de las carpetas. */
	esNucleo?: boolean;
	/** Audio generado (voz del proyecto) de lo que dice la celda, y el texto para el que se generó: si el texto cambia, deja de valer. */
	audioUrl?: string;
	audioTexto?: string;
}

/**
 * Un tablero con sus celdas en orden. La plantilla general (`esPlantilla`) la trae la app; un niño usa
 * esa mientras la docente no edite, y desde su primera edición tiene copia propia (`alumnoId`, `copiadoDe`).
 */
export interface Tablero {
	id: string;
	nombre: string;
	esPlantilla: boolean;
	alumnoId?: string;
	copiadoDe?: string;
	/** Tablero de entrada; los demás se alcanzan por carpetas. */
	principal: boolean;
	/** En el tablero principal: si al elegir una palabra dentro de una carpeta se vuelve solo al principal. Por defecto, sí. */
	volverAlElegir?: boolean;
	celdas: CeldaTablero[];
}

// 4. Estructura de Lectura Dual (Palabra + Pictograma + Audio)
export interface Silaba {
	texto: string;
	/** Sin audio grabado, se dice con la voz del dispositivo. */
	audioUrl?: string;
}

export interface CuentoPalabra {
	texto: string;
	/** Palabra base para buscar el pictograma si falta (p. ej. «saltar» para «salta»). */
	clave?: string;
	pictogramaUrl?: string;
	audioUrl?: string;
	silabas?: Silaba[];
}

export interface CuentoPagina {
	numeroPagina: number;
	textoCompleto: string;
	palabras: CuentoPalabra[];
	audioPaginaUrl?: string;
	imagenPaginaUrl?: string;
}

export interface Cuento {
	id?: string;
	nivelId: string;
	titulo: string;
	descripcion: string;
	portadaUrl?: string;
	paginas: CuentoPagina[];
	/** borrador → en_revision (la docente lo envía) → publicado (la revisora lo valida) */
	estado: 'borrador' | 'en_revision' | 'publicado'; // RF-13
	/** Posición en el catálogo del nivel (menor primero). Sin valor, va después de los que lo tienen. */
	orden?: number;
	/** Motivo por el que la revisora devolvió el cuento a borrador. */
	comentarioRevision?: string;
	fechaCreacion: string;
	fechaCambio?: string;
	/**
	 * De dónde viene (no se indexa). Sin valor: cuento incluido en la app (los sembrados). 'local': actividad de palabras
	 * creada antes de que las actividades pasaran al servidor; sigue solo en este navegador hasta que se sube. 'servidor': copia de un cuento guardado en el servidor.
	 */
	origen?: 'app' | 'servidor' | 'local';
	/** Docente que lo creó (solo en los cuentos del servidor). */
	autor?: { id: string; nombre: string };
	/** 'cuento' (por defecto) o 'actividad' de palabras sueltas con pictogramas. */
	tipo?: 'cuento' | 'actividad';
	/** Temas con que se agrupa (hasta 3). Solo los del servidor los traen; no se indexa. */
	temas?: Tema[];
}

/** Tema con que se agrupan cuentos y actividades (Animales, Familia…). */
export interface Tema {
	id: string;
	nombre: string;
}

// 5. Registro de Progreso Individual por Alumno
export interface Progreso {
  id?: string;
  alumnoId: string;
  cuentoId: string;
  completado: boolean;
  paginaActual?: number; // Última página leída (para calcular el porcentaje de avance)
  fechaUltimoAcceso: string;
}

// 6. Bitácora de actividad (alimenta el panel docente: sesiones, palabras escuchadas, registro)
/** Lo que se elige en el menú de calma. */
export type ActividadDeMenuCalma = 'respirar' | 'burbujas' | 'luciernagas' | 'dibujar' | 'sonidos';
/** Lo que queda en el registro: la respiración lleva su variante. */
export type ActividadCalma = ActividadDeMenuCalma | 'respirar-flor' | 'respirar-globo' | 'respirar-cuadrada';
export type EmocionCalma = 'enojado' | 'triste' | 'asustado' | 'cansado' | 'nervioso' | 'bien';

/** Qué actividades de calma le dejó la docente al niño (null = todas) y cuál le sugiere. */
export interface CalmaDelAlumno {
  actividades: ActividadDeMenuCalma[];
  sugerida: string | null;
}

/** Un momento de calma: qué hizo el niño, cuánto duró y cómo dijo sentirse al salir (con caritas). */
export interface RegistroCalma {
  actividades: ActividadCalma[];
  animo?: 'peor' | 'igual' | 'mejor';
  /** Cómo dijo sentirse al entrar a la calma. */
  emocion?: EmocionCalma;
  /** Desde dónde abrió la calma (ej. 'menu', 'boton', 'descanso'). */
  origen?: string;
  segundos: number;
}

export interface Registro {
  id?: string;
  alumnoId: string;
  tipo: 'sesion' | 'lectura' | 'tablero' | 'actividad' | 'calma' | 'mi_cuento';
  cuentoId?: string; // Para tipo 'actividad' y 'lectura': cuento al que pertenece
  paginaHasta?: number; // Solo para tipo 'lectura': página (base 1) hasta la que llegó
  aciertos?: number; // Solo para tipo 'actividad': juegos resueltos sin ayuda
  total?: number; // Solo para tipo 'actividad': juegos de la sesión
  dificiles?: string[]; // Solo para tipo 'actividad': palabras en las que necesitó ayuda
  descanso?: boolean; // Solo para tipo 'actividad': el juego le ofreció descansar y aceptó
  demo?: boolean; // Dato de ejemplo (se puede reemplazar al actualizar la demostración)
  detalle: string; // Ej: Leyó «El Auto de Ana» hasta la página 1
  lugar: 'liceo' | 'casa';
  fecha: string; // ISO
  palabrasEscuchadas?: number;
  pictogramaIds?: string[]; // Solo para tipo 'tablero'
  calma?: RegistroCalma; // Solo para tipo 'calma'
}

// 7. Cuento que el niño armó eligiendo pictogramas (Mi cuento). Solo ids de opciones: sin texto libre ni datos personales.
export interface MiCuento {
  id?: number;
  alumnoId: string;
  quien: string;
  donde: string;
  accion: string;
  fecha: string; // ISO
}
