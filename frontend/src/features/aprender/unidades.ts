import type { Alumno } from '@/types';
import { UNIDAD_DE_CUENTO, unidadDe } from '@/shared/config/unidades';

/**
 * ¿Puede el niño entrar a este cuento? Un cuento sin unidad siempre está abierto, y un alumno sin
 * `unidadesAbiertas` (aún no copiado del curso) lo ve todo abierto. Una unidad cerrada igual se abre si el niño
 * ya tiene avance en algún cuento de esa misma unidad: no se le quita lo que ya empezó.
 */
export function unidadAbierta(
  alumno: Pick<Alumno, 'unidadesAbiertas'> | undefined,
  cuentoId: string | undefined,
  idsConAvance: Set<string>,
): boolean {
  const unidad = unidadDe(cuentoId);
  if (!unidad) return true;
  const abiertas = alumno?.unidadesAbiertas;
  if (!abiertas || abiertas.includes(unidad)) return true;
  return Object.entries(UNIDAD_DE_CUENTO).some(([id, u]) => u === unidad && idsConAvance.has(id));
}
