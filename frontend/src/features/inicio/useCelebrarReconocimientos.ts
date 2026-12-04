import { useEffect, useState } from 'react';
import type { ReconocimientoDelServidor } from '@/api/alumno';
import { useReconocimientosDelServidor } from '@/sync/reconocimientosDelServidor';

/** Solo se celebran los regalos recientes: en una tablet nueva no se festejan de golpe los de meses atrás. */
export const DIAS_PARA_CELEBRAR = 3;

/**
 * Lo que el osito le dice al niño si su profesora le regaló monedas que aún no ha visto (o `null`).
 * Se celebra una sola vez: al verlas quedan marcadas por niño, y la celebración se mantiene en pantalla mientras
 * siga en el menú. En supervisión de la docente no se muestra ni se marca.
 */
export function useCelebrarReconocimientos(alumnoId: string | null, supervision: boolean): string | null {
  const recibidos = useReconocimientosDelServidor((s) => (alumnoId ? s.porAlumno[alumnoId] : undefined));
  const vistos = useReconocimientosDelServidor((s) => (alumnoId ? s.vistosPorAlumno[alumnoId] : undefined));
  const marcarVistos = useReconocimientosDelServidor((s) => s.marcarVistos);
  const [celebrando, setCelebrando] = useState<{ alumnoId: string; nuevos: ReconocimientoDelServidor[] } | null>(null);
  // La hora de entrar al menú fija qué cuenta como reciente (leer el reloj en cada render no sería puro)
  const [desde] = useState(() => Date.now() - DIAS_PARA_CELEBRAR * 86_400_000);

  const nuevos =
    alumnoId && !supervision ? (recibidos ?? []).filter((r) => !(vistos ?? []).includes(r.id) && Date.parse(r.creado) >= desde) : [];
  // Se fija al detectarlos (antes de marcarlos como vistos) para que el aviso no desaparezca al instante
  if (alumnoId && nuevos.length > 0 && (!celebrando || celebrando.alumnoId !== alumnoId)) setCelebrando({ alumnoId, nuevos });

  useEffect(() => {
    if (celebrando) marcarVistos(celebrando.alumnoId, celebrando.nuevos.map((r) => r.id));
  }, [celebrando, marcarVistos]);

  if (!alumnoId || supervision || !celebrando || celebrando.alumnoId !== alumnoId) return null;
  const monedas = celebrando.nuevos.reduce((suma, r) => suma + (Number.isFinite(r.monedas) ? Math.max(0, r.monedas) : 0), 0);
  if (monedas <= 0) return null;
  return `¡Tu profesora te regaló ${monedas} ${monedas === 1 ? 'moneda' : 'monedas'}!`;
}
