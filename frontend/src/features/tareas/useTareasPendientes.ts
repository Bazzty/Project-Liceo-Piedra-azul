import { useMemo } from 'react';
import { useCuentos } from '@/api';
import type { Asignacion } from '@/features/tareas/estadoTarea';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';

/**
 * Cuentos que la docente le dejó de tarea a este niño y que todavía no hizo (los más antiguos primero).
 * Las tareas vienen del servidor (con la última lista guardada si no hay conexión). Sin el niño entrado con el servidor
 * (p. ej. la docente acompañando desde su panel) no hay tareas que mostrar.
 */
export function useTareasPendientes(alumnoId: string | null) {
  const cuentos = useCuentos();
  const conServidor = useAuthStore((s) => !!s.alumnoToken && s.activeStudentId === alumnoId);
  const delServidor = useTareasDelServidor((s) => (alumnoId ? s.porAlumno[alumnoId] : undefined));

  return useMemo(() => {
    if (!alumnoId || !cuentos) return [];
    if (conServidor) {
      return (delServidor ?? [])
        .filter((t) => !t.hecha)
        .flatMap((t) => {
          const cuento = cuentos.find((c) => c.id === t.cuento && c.estado === 'publicado');
          const asignacion: Asignacion = {
            id: t.id,
            cuentoId: t.cuento,
            alumnos: [alumnoId],
            creada: '',
            ...(t.limite ? { limite: t.limite.slice(0, 10) } : {}),
            ...(t.nota ? { nota: t.nota } : {}),
          };
          return cuento ? [{ asignacion, cuento }] : [];
        });
    }
    return [];
  }, [alumnoId, cuentos, conServidor, delServidor]);
}
