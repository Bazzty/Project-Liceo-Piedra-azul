/**
 * Nombre del curso que se muestra en el panel docente (p. ej. «Kínder A»).
 * Se define con `VITE_NOMBRE_CURSO` al compilar. Si no se define, no se muestra.
 */
export const NOMBRE_CURSO = (import.meta.env.VITE_NOMBRE_CURSO ?? '').trim();

/** Une las partes de una etiqueta con « · », saltando las vacías. */
export const etiquetaCon = (...partes: Array<string | false | null | undefined>): string =>
  partes.filter((p): p is string => typeof p === 'string' && p.trim() !== '').join(' · ');
