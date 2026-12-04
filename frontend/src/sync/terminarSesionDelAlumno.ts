import { leerSesionAlumno, salir } from '@/api/alumno';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { enviarPendientes } from '@/sync/colaAlumno';

/**
 * El niño sale: la pantalla vuelve de inmediato, sin esperar al servidor. En segundo plano se manda lo que quedaba
 * pendiente y luego se cierra su ingreso (sin conexión no se insiste: su token vence solo).
 */
export function terminarSesionDelAlumno(): void {
  const token = useAuthStore.getState().alumnoToken ?? leerSesionAlumno()?.token ?? null;
  useAuthStore.getState().cerrarSesionAlumno();
  if (token) void enviarPendientes().finally(() => void salir(token));
}
