import type { EstadoDeTareaServidor, JuegoDelServidor, TareaDelServidor } from '@/api/docenteServidor';

/** Cómo se llama en pantalla lo que el servidor llama «atrasada». */
export type EstadoTarea = 'hecha' | 'pendiente' | 'vencida';

export const estadoParaPantalla = (estado: EstadoDeTareaServidor): EstadoTarea => (estado === 'atrasada' ? 'vencida' : estado);

/** Cómo le fue a un niño en una tarea: el primer juego de ese cuento desde que se asignó. */
export const resultadoDeTarea = (tarea: TareaDelServidor, juegos: JuegoDelServidor[]): JuegoDelServidor | undefined =>
  [...juegos]
    .filter((j) => j.cuento === tarea.cuento && j.ocurrido_at >= tarea.creada_at)
    .sort((a, b) => a.ocurrido_at.localeCompare(b.ocurrido_at))[0];

/** ¿Hay ya una tarea sin hacer que cubra esta propuesta? (para no sugerir lo mismo dos veces) */
export const yaHayTareaPendiente = (tareas: TareaDelServidor[], cuentoId: string, destino: 'todos' | string[]): boolean =>
  tareas.some((t) => {
    if (t.cuento !== cuentoId) return false;
    const pendiente = (e: { id: string; estado: EstadoDeTareaServidor }) => e.estado !== 'hecha';
    // Para todo el curso solo cuenta otra tarea también para todo el curso; para un niño, cualquiera que lo incluya
    return destino === 'todos'
      ? t.para_todo_el_curso && t.estudiantes.some(pendiente)
      : t.estudiantes.some((e) => destino.includes(e.id) && pendiente(e));
  });
