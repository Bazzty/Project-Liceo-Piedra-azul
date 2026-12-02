/** Pasa el lienzo a webp en base64: de lado máximo 1024 px y de menos de 400 000 caracteres (lo que acepta el servidor). */

export const LADO_MAXIMO = 1024;
export const CARACTERES_MAXIMOS = 400_000;

/** Reduce manteniendo la proporción; nunca agranda. */
export function tamanoReducido(ancho: number, alto: number, maximo: number = LADO_MAXIMO): { ancho: number; alto: number } {
  const escala = Math.min(1, maximo / Math.max(ancho, alto, 1));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

const LADOS = [LADO_MAXIMO, 800, 640, 480];
const CALIDADES = [0.85, 0.7, 0.55, 0.4];

/**
 * Devuelve el dibujo sobre su fondo como `data:image/webp;base64,...`, o `null` si el navegador no sabe crear webp
 * (cae a png) o ni así cabe en el límite. Prueba lados y calidades cada vez menores hasta que cabe.
 */
export function exportarWebp(
  lienzo: { width: number; height: number } & CanvasImageSource,
  fondo: string,
  crear: () => HTMLCanvasElement = () => document.createElement('canvas'),
): string | null {
  for (const lado of LADOS) {
    const { ancho, alto } = tamanoReducido(lienzo.width, lienzo.height, lado);
    const copia = crear();
    copia.width = ancho;
    copia.height = alto;
    const ctx = copia.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(lienzo, 0, 0, ancho, alto);
    for (const calidad of CALIDADES) {
      const url = copia.toDataURL('image/webp', calidad);
      if (!url.startsWith('data:image/webp')) {
        // Safari antiguo no crea webp: se usa png (pesa más, así que se sigue achicando hasta que quepa)
        const png = copia.toDataURL('image/png');
        if (png.startsWith('data:image/png') && png.length <= CARACTERES_MAXIMOS) return png;
        break;
      }
      if (url.length <= CARACTERES_MAXIMOS) return url;
    }
  }
  return null;
}
