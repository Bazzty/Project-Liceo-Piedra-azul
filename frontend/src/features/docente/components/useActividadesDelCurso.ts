import { useMemo } from 'react';
import { fechaDeHace, useActividadesDeEstudiantes, type ActividadDelServidor } from '@/api/docenteServidor';

/** Cuántos días hacia atrás se mira la actividad de cada niño en las fichas y los informes. */
export const DIAS_DE_ACTIVIDAD = 60;

/** Desde cuándo se pide la actividad: igual para todas las pantallas, así comparten lo ya pedido. */
export const useDesdeDeActividad = () => useMemo(() => fechaDeHace(DIAS_DE_ACTIVIDAD), []);

/** La actividad de cada niño del curso, por su id (una petición por niño; se reutilizan entre pantallas). */
export function useActividadesDelCurso(ids: string[], habilitado = true) {
  const desde = useDesdeDeActividad();
  const { datos, cargando, error } = useActividadesDeEstudiantes(ids, desde, habilitado);
  const porEstudiante = useMemo(() => {
    const mapa = new Map<string, ActividadDelServidor>();
    ids.forEach((id, i) => {
      const a = datos[i];
      if (a) mapa.set(id, a);
    });
    return mapa;
  }, [ids, datos]);
  return { porEstudiante, cargando, error };
}
