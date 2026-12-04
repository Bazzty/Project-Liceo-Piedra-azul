import { useEffect, useState } from 'react';
import { useAlumno } from '@/api';

/** Una opción que la docente puede dejar en pausa por un rato. */
export type OpcionEnPausa = 'tienda' | 'juegos';

/** El máximo que acepta `setTimeout` (unos 24 días); una pausa más larga se espera por tramos. */
const MAXIMO_TIMEOUT_MS = 2_147_483_647;

/** `true` solo si `hasta` es una fecha válida que aún no llega. Sin fecha o con fecha rara no hay pausa. */
export function estaEnPausa(hasta: string | null | undefined, ahora = Date.now()): boolean {
  if (!hasta) return false;
  const t = Date.parse(hasta);
  return Number.isFinite(t) && t > ahora;
}

/**
 * Si la tienda o los juegos de este niño están en pausa. Al llegar la hora vuelve a `false` sola, sin recargar:
 * un único temporizador hasta la fecha (nada de revisar cada segundo), que se limpia al desmontar o si cambia la pausa.
 * Nunca toca lo ganado: solo decide si se muestra la entrada.
 */
export function useEnPausa(alumnoId: string | null | undefined, opcion: OpcionEnPausa): boolean {
  const alumno = useAlumno(alumnoId);
  const hasta = alumno?.pausas?.[opcion] ?? null;
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    if (!hasta) return;
    const t = Date.parse(hasta);
    if (!Number.isFinite(t) || ahora >= t) return; // sin pausa o ya vencida: nada que esperar
    const id = setTimeout(() => setAhora(Date.now()), Math.min(Math.max(t - Date.now(), 0), MAXIMO_TIMEOUT_MS));
    return () => clearTimeout(id);
  }, [hasta, ahora]);

  return estaEnPausa(hasta, ahora);
}
