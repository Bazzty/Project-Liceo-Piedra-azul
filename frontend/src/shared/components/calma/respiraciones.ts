import type { ActividadCalma } from '@/types';

export type VarianteRespiracion = 'circulo' | 'flor' | 'globo' | 'cuadrada';
export type CantidadRespiros = 3 | 5 | 8;
export const CANTIDADES: CantidadRespiros[] = [3, 5, 8];

/** Cómo queda anotada en el registro cada variante. */
export const ACTIVIDAD_DE_VARIANTE: Record<VarianteRespiracion, ActividadCalma> = {
  circulo: 'respirar',
  flor: 'respirar-flor',
  globo: 'respirar-globo',
  cuadrada: 'respirar-cuadrada',
};
