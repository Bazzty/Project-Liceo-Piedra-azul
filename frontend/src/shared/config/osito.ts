import type { LookOsito, OsitoColorId } from '@/types';

/** El osito tal como viene: celeste y sin ropa. Es gratis y todos lo tienen. */
export const LOOK_BASE: LookOsito = { color: 'celeste' };

export interface ColorOsito {
  nombre: string;
  /** Color del pelaje del cuerpo (el mismo de la cabeza). */
  cuerpo: string;
  /** Brillo del pelaje; también es el color de los párpados al pestañear. */
  brillo: string;
  /** Archivo de la cabeza en public/assets/personajes/oso/: solo cambia el pelaje, la cara queda igual. */
  cabeza: string;
}

export const COLORES_OSITO: Record<OsitoColorId, ColorOsito> = {
  celeste: { nombre: 'Celeste', cuerpo: '#52aeba', brillo: '#6ad3d1', cabeza: 'cabeza_base.png' },
  cafe: { nombre: 'Café', cuerpo: '#9e7756', brillo: '#b38c6b', cabeza: 'cabeza_cafe.webp' },
  rosado: { nombre: 'Rosado', cuerpo: '#ba6584', brillo: '#d37d9d', cabeza: 'cabeza_rosado.webp' },
  verde: { nombre: 'Verde', cuerpo: '#6eab62', brillo: '#85c279', cabeza: 'cabeza_verde.webp' },
  miel: { nombre: 'Miel', cuerpo: '#bd9a47', brillo: '#d7b35f', cabeza: 'cabeza_miel.webp' },
};

/** Ruta pública de la cabeza del osito para un color. */
export const urlCabezaOsito = (color: OsitoColorId): string => {
  const base = import.meta.env.BASE_URL || '/';
  return `${base}assets/personajes/oso/${COLORES_OSITO[color].cabeza}`.replace(/\/\//g, '/');
};

/** Lo que el osito puede llevar: un color y una prenda por parte del cuerpo. */
export type RanuraOsito = keyof LookOsito;

export type CategoriaTienda = 'colores' | 'gorros' | 'lentes' | 'poleras' | 'zapatillas';

export const CATEGORIAS_TIENDA: { id: CategoriaTienda; nombre: string }[] = [
  { id: 'colores', nombre: 'Colores' },
  { id: 'gorros', nombre: 'Gorros' },
  { id: 'lentes', nombre: 'Lentes' },
  { id: 'poleras', nombre: 'Poleras' },
  { id: 'zapatillas', nombre: 'Zapatillas' },
];

export interface ArticuloTienda {
  id: string;
  categoria: CategoriaTienda;
  nombre: string;
  /** Monedas que cuesta. 0 = viene con el osito. */
  precio: number;
  ranura: RanuraOsito;
  valor: string;
}

/** Lo que se vende en la tienda. Precios pensados para que un niño compre algo cada 2 o 3 cuentos. */
export const ARTICULOS_TIENDA: ArticuloTienda[] = [
  { id: 'color-celeste', categoria: 'colores', nombre: 'Celeste', precio: 0, ranura: 'color', valor: 'celeste' },
  { id: 'color-cafe', categoria: 'colores', nombre: 'Café', precio: 10, ranura: 'color', valor: 'cafe' },
  { id: 'color-rosado', categoria: 'colores', nombre: 'Rosado', precio: 10, ranura: 'color', valor: 'rosado' },
  { id: 'color-verde', categoria: 'colores', nombre: 'Verde', precio: 10, ranura: 'color', valor: 'verde' },
  { id: 'color-miel', categoria: 'colores', nombre: 'Miel', precio: 10, ranura: 'color', valor: 'miel' },
  { id: 'gorro-lana', categoria: 'gorros', nombre: 'Gorro de lana', precio: 8, ranura: 'gorro', valor: 'lana' },
  { id: 'gorro-gorra', categoria: 'gorros', nombre: 'Gorra azul', precio: 8, ranura: 'gorro', valor: 'gorra' },
  { id: 'lentes-redondos', categoria: 'lentes', nombre: 'Lentes redondos', precio: 6, ranura: 'lentes', valor: 'redondos' },
  { id: 'lentes-estrella', categoria: 'lentes', nombre: 'Lentes de estrella', precio: 6, ranura: 'lentes', valor: 'estrella' },
  { id: 'polera-estrella', categoria: 'poleras', nombre: 'Polera estrella', precio: 8, ranura: 'polera', valor: 'estrella' },
  { id: 'polera-rayas', categoria: 'poleras', nombre: 'Polera a rayas', precio: 8, ranura: 'polera', valor: 'rayas' },
  { id: 'zapatillas-roja', categoria: 'zapatillas', nombre: 'Zapatillas rojas', precio: 6, ranura: 'zapatillas', valor: 'roja' },
  { id: 'zapatillas-azul', categoria: 'zapatillas', nombre: 'Zapatillas azules', precio: 6, ranura: 'zapatillas', valor: 'azul' },
];

/** Las monedas premian el esfuerzo, no los aciertos: así no gana menos el niño al que más le cuesta. */
export const MONEDAS_POR = {
  /** Cada cuento distinto que termina (releerlo no suma otra vez). */
  cuento: 3,
  /** Cada cuento distinto cuyos juegos hace. */
  actividades: 2,
  /** Cada tarea de la docente que cumple. */
  tarea: 2,
} as const;
