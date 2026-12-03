import type { Registro } from '@/types';

export const ESTRELLAS_MAX = 3;
const UMBRAL_DE_ACIERTO = 0.8;

const diaLocal = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Estrellas de un cuento: una por cada día distinto (hora local) en que jugó sus juegos con 80 % o más sin ayuda. Máximo 3. */
export function estrellasDeCuento(registros: Registro[], cuentoId: string): number {
  const dias = new Set<string>();
  for (const r of registros) {
    if (r.tipo !== 'actividad' || r.cuentoId !== cuentoId) continue;
    const total = r.total ?? 0;
    if (total > 0 && (r.aciertos ?? 0) / total >= UMBRAL_DE_ACIERTO) dias.add(diaLocal(r.fecha));
  }
  return Math.min(dias.size, ESTRELLAS_MAX);
}

/** Estrellas de un nivel: el promedio (hacia abajo) de las estrellas de sus cuentos. */
export function estrellasDeNivel(registros: Registro[], cuentoIds: string[]): number {
  if (cuentoIds.length === 0) return 0;
  const suma = cuentoIds.reduce((acc, id) => acc + estrellasDeCuento(registros, id), 0);
  return Math.floor(suma / cuentoIds.length);
}
