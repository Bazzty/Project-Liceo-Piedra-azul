import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ReconocimientoDelServidor } from '@/api/alumno';

interface ReconocimientosState {
  /** Última lista que el servidor dio a cada niño: sirve sin conexión. */
  porAlumno: Record<string, ReconocimientoDelServidor[]>;
  /** Ids que cada niño ya vio celebrar, para felicitarlo una sola vez. */
  vistosPorAlumno: Record<string, string[]>;
  guardar: (alumnoId: string, reconocimientos: ReconocimientoDelServidor[]) => void;
  marcarVistos: (alumnoId: string, ids: string[]) => void;
}

/** Caché de las monedas extra que la docente le dio a cada niño y de cuáles ya celebró, guardada en este navegador. */
export const useReconocimientosDelServidor = create<ReconocimientosState>()(
  persist(
    (set) => ({
      porAlumno: {},
      vistosPorAlumno: {},
      guardar: (alumnoId, reconocimientos) => set((s) => ({ porAlumno: { ...s.porAlumno, [alumnoId]: reconocimientos } })),
      marcarVistos: (alumnoId, ids) =>
        set((s) => ({ vistosPorAlumno: { ...s.vistosPorAlumno, [alumnoId]: [...new Set([...(s.vistosPorAlumno[alumnoId] ?? []), ...ids])] } })),
    }),
    { name: 'reconocimientos-alumno', version: 1 },
  ),
);
