import type { Registro } from '@/types';

/** Tarea que la docente deja a un niño o al curso: un cuento. Las tareas viven en el servidor; esta es su forma en pantalla. */
export interface Asignacion {
  id: string;
  cuentoId: string;
  /** Ids de los niños, o 'todos' para todo el curso. */
  alumnos: string[] | 'todos';
  /** ISO de cuando se asignó: solo cuenta lo que el niño haga desde ese momento. */
  creada: string;
  /** Fecha límite (AAAA-MM-DD), opcional. */
  limite?: string;
  nota?: string;
}

export type EstadoTarea = 'hecha' | 'pendiente' | 'vencida';

/** Ids de los niños a quienes va dirigida la tarea. */
export const destinatarios = (a: Asignacion, todosLosIds: string[]): string[] => (a.alumnos === 'todos' ? todosLosIds : a.alumnos);

export const esParaAlumno = (a: Asignacion, alumnoId: string): boolean => a.alumnos === 'todos' || a.alumnos.includes(alumnoId);

const hoyCorto = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** La sesión de actividades con que el niño cumplió la tarea (la primera hecha desde que se asignó). */
export const resultadoDeTarea = (a: Asignacion, alumnoId: string, registros: Registro[]): Registro | undefined =>
  registros
    .filter((r) => r.alumnoId === alumnoId && r.tipo === 'actividad' && r.cuentoId === a.cuentoId && r.fecha >= a.creada)
    .sort((x, y) => x.fecha.localeCompare(y.fecha))[0];

export const estadoTarea = (a: Asignacion, alumnoId: string, registros: Registro[]): EstadoTarea => {
  if (resultadoDeTarea(a, alumnoId, registros)) return 'hecha';
  return a.limite && a.limite < hoyCorto() ? 'vencida' : 'pendiente';
};

/** "12/10" a partir de AAAA-MM-DD. */
export const formatearLimite = (limite: string): string => `${limite.slice(8, 10)}/${limite.slice(5, 7)}`;
