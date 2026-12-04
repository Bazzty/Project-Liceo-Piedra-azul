import { useMemo } from 'react';
import { useAlumno, useProgresosDeAlumno, useRegistrosDeAlumno } from '@/api';
import { calcularMonedas, type CuentaMonedas } from '@/features/tienda/monedas';
import { useReconocimientosDelServidor } from '@/sync/reconocimientosDelServidor';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';

/** Monedas del niño, al día con su avance. `null` mientras se cargan sus datos. */
export function useMonedas(alumnoId: string | null): CuentaMonedas | null {
  const alumno = useAlumno(alumnoId);
  const progresos = useProgresosDeAlumno(alumnoId);
  const registros = useRegistrosDeAlumno(alumnoId);
  // Las tareas vienen del servidor (última lista guardada si no hay conexión), que ya dice cuáles hizo
  const tareasHechas = useTareasDelServidor((s) => (alumnoId ? (s.porAlumno[alumnoId] ?? []).filter((t) => t.hecha).length : 0));
  // Las monedas extra de la profesora también vienen del servidor (última lista guardada si no hay conexión)
  const reconocimientos = useReconocimientosDelServidor((s) => (alumnoId ? s.porAlumno[alumnoId] : undefined));
  const extras = useMemo(() => (reconocimientos ?? []).reduce((suma, r) => suma + (Number.isFinite(r.monedas) ? Math.max(0, r.monedas) : 0), 0), [reconocimientos]);

  return useMemo(() => {
    if (!alumnoId || !progresos || !registros) return null;
    return calcularMonedas(alumnoId, progresos, registros, tareasHechas, alumno?.osito?.compradas ?? [], extras);
  }, [alumnoId, alumno, progresos, registros, tareasHechas, extras]);
}
