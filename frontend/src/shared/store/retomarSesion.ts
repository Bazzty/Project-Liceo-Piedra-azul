import { alVencerLaSesion, haySesionGuardada, retomarSesionDelServidor } from '@/api/servidor';
import { useAuthStore } from '@/shared/store/useAuthStore';

/**
 * Retoma la cuenta del token guardado en esta pestaña (tras recargar la página). Sin token, no hace nada.
 * Marca `retomandoSesion` en el acto para que las guardas esperen en vez de mandar al login.
 */
export async function retomarSesion(): Promise<void> {
  if (!haySesionGuardada()) return;
  useAuthStore.setState({ retomandoSesion: true });
  const resultado = await retomarSesionDelServidor();
  // Si mientras tanto alguien ingresó o salió, esa decisión manda.
  if (!useAuthStore.getState().retomandoSesion) return;
  if (resultado.ok) {
    const u = resultado.usuario;
    useAuthStore.getState().login({ id: u.id, nombre: u.nombre, email: u.email, role: u.rol, debeCambiarClave: u.debeCambiarClave, revisaCuentos: u.revisaCuentos });
  } else {
    useAuthStore.setState({ retomandoSesion: false });
  }
}

/** Si el servidor responde que el token ya no vale, el panel se cierra en todas las pantallas a la vez. */
export function vigilarVencimientoDeSesion(): void {
  alVencerLaSesion(() => {
    const { role, logout } = useAuthStore.getState();
    if (role === 'admin' || role === 'docente') logout();
  });
}
