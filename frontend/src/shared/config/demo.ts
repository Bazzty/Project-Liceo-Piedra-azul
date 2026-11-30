/**
 * Activa los datos y atajos de demostración (alumnos ficticios, tarjetas de ejemplo, botón de restablecer).
 * Solo vale en desarrollo y con `VITE_DATOS_DEMO=true`. En producción `import.meta.env.DEV` es siempre false,
 * así que esta constante queda en false y Vite elimina del bundle el código y los datos demo.
 */
export const DATOS_DEMO = import.meta.env.DEV && import.meta.env.VITE_DATOS_DEMO === 'true';
