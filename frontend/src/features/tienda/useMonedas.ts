import { useMemo } from 'react';
import { useAlumno, useProgresosDeAlumno, useRegistrosDeAlumno } from '@/api';
import { calcularMonedas, type CuentaMonedas } from '@/features/tienda/monedas';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';

/** Monedas del niño, al día con su avance. `null` mientras se cargan sus datos. */
export function useMonedas(alumnoId: string | null): CuentaMonedas | null {
  const alumno = useAlumno(alumnoId);
  const progresos = useProgresosDeAlumno(alumnoId);
  const registros = useRegistrosDeAlumno(alumnoId);
  // Las tareas vienen del servidor (última lista guardada si no hay conexión), que ya dice cuáles hizo
  const tareasHechas = useTareasDelServidor((s) => (alumnoId ? (s.porAlumno[alumnoId] ?? []).filter((t) => t.hecha).length : 0));

  return useMemo(() => {
    if (!alumnoId || !progresos || !registros) return null;
    return calcularMonedas(alumnoId, progresos, registros, tareasHechas, alumno?.osito?.compradas ?? []);
  }, [alumnoId, alumno, progresos, registros, tareasHechas]);
}
