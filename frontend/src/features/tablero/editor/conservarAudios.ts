import { textoHablado } from '@/features/tablero/audioDeCeldas';
import type { Conjunto } from '@/features/tablero/edicionTablero';
import type { CeldaTablero, Tablero } from '@/types';

const celdasDe = (c: Conjunto): CeldaTablero[] => [c.principal, ...c.carpetas].flatMap((t) => t.celdas);

/**
 * Al volver a una versión anterior del tablero («Deshacer»), conserva los audios generados después de ella: toda celda
 * que sigue existiendo y cuyo audio sigue siendo de lo que dice, mantiene el audio más reciente.
 */
export function conservarAudios(objetivo: Conjunto, actual: Conjunto): Conjunto {
  const actuales = new Map(celdasDe(actual).map((c) => [c.id, c]));
  const celda = (c: CeldaTablero): CeldaTablero => {
    const vigente = actuales.get(c.id);
    if (!vigente?.audioUrl || vigente.audioTexto !== textoHablado(c) || vigente.audioUrl === c.audioUrl) return c;
    return { ...c, audioUrl: vigente.audioUrl, audioTexto: vigente.audioTexto };
  };
  const tablero = (t: Tablero): Tablero => ({ ...t, celdas: t.celdas.map(celda) });
  return { principal: tablero(objetivo.principal), carpetas: objetivo.carpetas.map(tablero) };
}
