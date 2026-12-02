import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { TareaDelServidor } from '@/api/alumno';

interface TareasState {
  /** Última lista que el servidor dio a cada niño: sirve sin conexión. */
  porAlumno: Record<string, TareaDelServidor[]>;
  guardar: (alumnoId: string, tareas: TareaDelServidor[]) => void;
}

/** Caché de las tareas del niño (las que dejó la docente), guardada en este navegador. */
export const useTareasDelServidor = create<TareasState>()(
  persist(
    (set) => ({
      porAlumno: {},
      guardar: (alumnoId, tareas) => set((s) => ({ porAlumno: { ...s.porAlumno, [alumnoId]: tareas } })),
    }),
    { name: 'tareas-alumno', version: 1 },
  ),
);
