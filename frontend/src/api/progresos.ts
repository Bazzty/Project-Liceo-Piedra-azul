import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { encolar } from '@/sync/colaAlumno';
import type { Progreso } from '@/types';

export const listarProgresos = () => db.progresos.toArray();
export const listarProgresosDeAlumno = (alumnoId: string) =>
  db.progresos.where('alumnoId').equals(alumnoId).toArray();

/** Guarda el progreso en este navegador y, si el niño entró con el servidor, lo encola para enviarlo. */
export async function registrarProgreso(progreso: Progreso) {
  const clave = await db.progresos.add(progreso);
  try {
    await encolar({
      tipo: 'progreso',
      estudianteId: progreso.alumnoId,
      payload: {
        cuento: progreso.cuentoId,
        completado: progreso.completado,
        ...(progreso.paginaActual && progreso.paginaActual >= 1 ? { pagina_actual: progreso.paginaActual } : {}),
        ultimo_acceso_at: progreso.fechaUltimoAcceso,
      },
    });
  } catch (error) {
    // El progreso local ya quedó guardado: un fallo de la cola no debe romper la pantalla del niño.
    console.warn('No se pudo encolar el progreso para el servidor', error);
  }
  return clave;
}

/** Cuentos distintos que el alumno completó (releer un cuento no suma otra estrella). */
export const contarCompletados = (progresos: Progreso[] | undefined) =>
  new Set((progresos ?? []).filter((p) => p.completado).map((p) => p.cuentoId)).size;

export const useProgresos = () => useLiveQuery(() => listarProgresos(), []);
export const useProgresosDeAlumno = (alumnoId?: string | null) =>
  useLiveQuery(async () => (alumnoId ? listarProgresosDeAlumno(alumnoId) : []), [alumnoId]);
