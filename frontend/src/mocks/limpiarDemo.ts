import { db } from '@/db/db';
import { useTarjetasStore } from '@/features/acceso/useTarjetasStore';
import { useAsignacionesStore } from '@/features/tareas/useAsignacionesStore';

/** Ids fijos de los alumnos ficticios que sembraban las versiones con demostración. Ningún alumno real los usa. */
export const IDS_ALUMNOS_DEMO = [
  'estudiante-mateo',
  'estudiante-sofia',
  'estudiante-benjamin',
  'estudiante-valentina',
  'estudiante-joaquin',
  'estudiante-emilia',
] as const;

/**
 * Quita los datos de demostración que quedaron guardados en navegadores que usaron versiones anteriores:
 * los alumnos ficticios (por su id fijo), todo lo que cuelga de ellos (progreso, registros, «Mi cuento» y su
 * tablero propio), los registros marcados `demo`, sus tarjetas de acceso y las tareas de ejemplo.
 * No toca el contenido (cuentos, niveles, pictogramas, plantilla del tablero) ni nada de otros alumnos.
 * Es idempotente: si no hay nada de la demostración, no cambia nada.
 */
export async function limpiarDatosDemo() {
  const ids: string[] = [...IDS_ALUMNOS_DEMO];
  await db.transaction('rw', [db.alumnos, db.progresos, db.registros, db.misCuentos, db.tableros], async () => {
    await db.progresos.where('alumnoId').anyOf(ids).delete();
    await db.registros.where('alumnoId').anyOf(ids).delete();
    await db.registros.filter((r) => r.demo === true).delete();
    await db.misCuentos.where('alumnoId').anyOf(ids).delete();
    await db.tableros.where('alumnoId').anyOf(ids).delete();
    await db.alumnos.bulkDelete(ids);
  });

  const esDemo = (alumnoId: string) => ids.includes(alumnoId);
  const { tarjetas } = useTarjetasStore.getState();
  if (tarjetas.some((t) => esDemo(t.alumnoId))) {
    useTarjetasStore.setState({ tarjetas: tarjetas.filter((t) => !esDemo(t.alumnoId)) });
  }
  const { asignaciones } = useAsignacionesStore.getState();
  if (asignaciones.some((a) => a.id.startsWith('tarea-demo-'))) {
    useAsignacionesStore.setState({ asignaciones: asignaciones.filter((a) => !a.id.startsWith('tarea-demo-')) });
  }
}
