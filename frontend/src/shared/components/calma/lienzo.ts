/** Trazos del lienzo de dibujo: se guardan como puntos para poder deshacer y volver a pintar con trazos suaves. */

export interface Punto {
  x: number;
  y: number;
  /** Factor del grosor (1 = normal). Con lápiz sensible a la presión varía; con dedo o mouse siempre es 1. */
  p: number;
}

export interface Trazo {
  color: string;
  /** Grosor base en píxeles. */
  tamano: number;
  borrar: boolean;
  puntos: Punto[];
}

export interface ColorPincel {
  id: string;
  nombre: string;
  valor: string;
}

/** Ocho colores suaves, sin contrastes fuertes: todos se ven sobre fondo blanco y sobre fondo oscuro. */
export const COLORES: ColorPincel[] = [
  { id: 'azul', nombre: 'Azul', valor: '#4f86b8' },
  { id: 'verde', nombre: 'Verde', valor: '#5fae82' },
  { id: 'amarillo', nombre: 'Amarillo', valor: '#e3bf5f' },
  { id: 'naranja', nombre: 'Naranja', valor: '#e0925f' },
  { id: 'rosa', nombre: 'Rosado', valor: '#de8aa3' },
  { id: 'lila', nombre: 'Lila', valor: '#9283c8' },
  { id: 'cafe', nombre: 'Café', valor: '#8c6d58' },
  { id: 'gris', nombre: 'Gris', valor: '#6f7f88' },
];

export interface TamanoPincel {
  id: 'fino' | 'medio' | 'grueso';
  nombre: string;
  valor: number;
}

export const TAMANOS: TamanoPincel[] = [
  { id: 'fino', nombre: 'Fino', valor: 6 },
  { id: 'medio', nombre: 'Medio', valor: 14 },
  { id: 'grueso', nombre: 'Grueso', valor: 28 },
];

export type Fondo = 'blanco' | 'oscuro';
export const FONDOS: Record<Fondo, string> = { blanco: '#fffdf8', oscuro: '#1d3b4f' };

const medio = (a: Punto, b: Punto) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Con lápiz, la presión cambia el grosor entre 0,4 y 1,3 veces; con dedo o mouse no cambia. */
export const factorDePresion = (tipo: string, presion: number): number => (tipo === 'pen' && presion > 0 ? 0.4 + presion * 0.9 : 1);

const preparar = (ctx: CanvasRenderingContext2D, t: Trazo, factor: number) => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = t.borrar ? 'destination-out' : 'source-over';
  ctx.strokeStyle = t.borrar ? '#000' : t.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = t.tamano * factor * (t.borrar ? 1.6 : 1);
};

/** Pinta el tramo que termina en el punto `i` (curva suave por los puntos medios). Con un solo punto, dibuja un círculo. */
export function pintarTramo(ctx: CanvasRenderingContext2D, t: Trazo, i: number): void {
  const { puntos } = t;
  if (puntos.length === 1) {
    preparar(ctx, t, puntos[0].p);
    ctx.beginPath();
    ctx.arc(puntos[0].x, puntos[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (i < 1 || i >= puntos.length) return;
  const desde = i >= 2 ? medio(puntos[i - 2], puntos[i - 1]) : puntos[0];
  const hasta = medio(puntos[i - 1], puntos[i]);
  preparar(ctx, t, puntos[i].p);
  ctx.beginPath();
  ctx.moveTo(desde.x, desde.y);
  ctx.quadraticCurveTo(puntos[i - 1].x, puntos[i - 1].y, hasta.x, hasta.y);
  ctx.stroke();
}

/** El último medio tramo, del punto medio al último punto: sin él el trazo se queda corto. */
export function pintarCola(ctx: CanvasRenderingContext2D, t: Trazo): void {
  const { puntos } = t;
  if (puntos.length < 2) return;
  const n = puntos.length - 1;
  const desde = medio(puntos[n - 1], puntos[n]);
  preparar(ctx, t, puntos[n].p);
  ctx.beginPath();
  ctx.moveTo(desde.x, desde.y);
  ctx.lineTo(puntos[n].x, puntos[n].y);
  ctx.stroke();
}

export function pintarTrazo(ctx: CanvasRenderingContext2D, t: Trazo): void {
  if (t.puntos.length === 1) pintarTramo(ctx, t, 0);
  else {
    for (let i = 1; i < t.puntos.length; i++) pintarTramo(ctx, t, i);
    pintarCola(ctx, t);
  }
  ctx.globalCompositeOperation = 'source-over';
}
