import { useAlumno } from '@/api';
import { LOOK_BASE } from '@/shared/config/osito';
import { useAuthStore } from '@/shared/store/useAuthStore';
import type { LookOsito } from '@/types';

/** Cómo se ve el osito del niño que está jugando. Sin niño (pantalla de ingreso, panel docente), el osito de siempre. */
export const useLookOsito = (): LookOsito => {
  const activeStudentId = useAuthStore((s) => s.activeStudentId);
  const alumno = useAlumno(activeStudentId);
  return alumno?.osito?.look ?? LOOK_BASE;
};
