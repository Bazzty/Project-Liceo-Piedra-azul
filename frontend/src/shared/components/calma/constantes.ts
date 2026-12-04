import type { ActividadDeMenuCalma, EmocionCalma } from '@/types';

/** Fondo propio de la calma: quieto, de poco contraste, no cambia con la paleta elegida. */
export const FONDO_CALMA = 'linear-gradient(180deg, #23506b 0%, #2f6e7c 55%, #3f8587 100%)';

export const ACTIVIDADES_DE_MENU: ActividadDeMenuCalma[] = ['respirar', 'burbujas', 'luciernagas', 'dibujar', 'sonidos'];

/** Con qué sugerir una actividad según cómo se siente (sin sugerencia propia de la docente). */
export const SUGERIDA_POR_EMOCION: Partial<Record<EmocionCalma, ActividadDeMenuCalma>> = {
  enojado: 'respirar',
  nervioso: 'respirar',
  triste: 'dibujar',
  asustado: 'sonidos',
  cansado: 'luciernagas',
};

export const NOMBRE_ACTIVIDAD: Record<ActividadDeMenuCalma, string> = {
  respirar: 'Respirar',
  burbujas: 'Burbujas',
  luciernagas: 'Luces',
  dibujar: 'Dibujar',
  sonidos: 'Sonidos',
};

export interface DatosEmocion {
  id: EmocionCalma;
  etiqueta: string;
  /** Lo que dice el osito al elegirla. */
  validacion: string;
}

export const EMOCIONES: DatosEmocion[] = [
  { id: 'enojado', etiqueta: 'Enojado', validacion: 'Está bien sentirse enojado. Vamos a calmarnos juntos.' },
  { id: 'triste', etiqueta: 'Triste', validacion: 'Está bien sentirse triste. Estoy contigo.' },
  { id: 'asustado', etiqueta: 'Asustado', validacion: 'Está bien sentir miedo. Aquí estás a salvo.' },
  { id: 'cansado', etiqueta: 'Cansado', validacion: 'Está bien sentirse cansado. Vamos a descansar.' },
  { id: 'nervioso', etiqueta: 'Nervioso', validacion: 'Está bien sentirse nervioso. Vamos a calmarnos juntos.' },
  { id: 'bien', etiqueta: 'Bien', validacion: '¡Qué bueno que te sientes bien! Sigamos tranquilos.' },
];

/** La actividad que se destaca: la de la docente si es válida y está permitida; si no, la que va con la emoción. */
export function actividadSugerida(
  permitidas: ActividadDeMenuCalma[],
  sugeridaDelNino: string | null | undefined,
  emocion: EmocionCalma | null,
): ActividadDeMenuCalma | null {
  const candidata = (ACTIVIDADES_DE_MENU as string[]).includes(sugeridaDelNino ?? '') ? (sugeridaDelNino as ActividadDeMenuCalma) : null;
  if (candidata && permitidas.includes(candidata)) return candidata;
  const porEmocion = emocion ? SUGERIDA_POR_EMOCION[emocion] : undefined;
  return porEmocion && permitidas.includes(porEmocion) ? porEmocion : null;
}

/** Las actividades que el niño puede usar: las de la docente, o todas si no dejó ninguna lista. */
export function actividadesPermitidas(calma: { actividades?: ActividadDeMenuCalma[] } | null | undefined): ActividadDeMenuCalma[] {
  const lista = calma?.actividades?.filter((a) => ACTIVIDADES_DE_MENU.includes(a));
  return lista && lista.length > 0 ? ACTIVIDADES_DE_MENU.filter((a) => lista.includes(a)) : ACTIVIDADES_DE_MENU;
}
