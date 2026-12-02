import type { Progreso, Registro } from '@/types';
import { ARTICULOS_TIENDA, MONEDAS_POR } from '@/shared/config/osito';

export interface CuentaMonedas {
  cuentos: number;
  actividades: number;
  tareas: number;
  ganadas: number;
  gastadas: number;
  /** Lo que le queda para gastar en la tienda. */
  saldo: number;
}

/**
 * Monedas de un niño. Salen de lo que hizo (como los stickers), así que siempre cuadran con su avance:
 * no se guardan aparte ni se pueden inventar. Lo único guardado son las compras.
 */
export const calcularMonedas = (
  alumnoId: string,
  progresos: Progreso[],
  registros: Registro[],
  /** Tareas de la docente que el servidor ya marcó como hechas. */
  tareasHechas: number,
  compradas: string[],
): CuentaMonedas => {
  const cuentos = new Set(progresos.filter((p) => p.alumnoId === alumnoId && p.completado).map((p) => p.cuentoId)).size;
  const actividades = new Set(
    registros.filter((r) => r.alumnoId === alumnoId && r.tipo === 'actividad' && r.cuentoId && (r.aciertos ?? 0) > 0).map((r) => r.cuentoId as string),
  ).size;
  const tareas = Math.max(0, tareasHechas);

  const ganadas = cuentos * MONEDAS_POR.cuento + actividades * MONEDAS_POR.actividades + tareas * MONEDAS_POR.tarea;
  const gastadas = compradas.reduce((suma, id) => suma + (ARTICULOS_TIENDA.find((a) => a.id === id)?.precio ?? 0), 0);
  return { cuentos, actividades, tareas, ganadas, gastadas, saldo: Math.max(0, ganadas - gastadas) };
};
