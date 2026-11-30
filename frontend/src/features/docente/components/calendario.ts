import type { PeriodoDelServidor } from '@/api/servidor';

/** Fecha local AAAA-MM-DD (sin pasar por UTC: «hoy» es el día del liceo). */
export const aClave = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const deClave = (clave: string) => {
  const [a, m, d] = clave.split('-').map(Number);
  return new Date(a, m - 1, d);
};

/** Días que faltan de `desde` a `hasta` (negativo si ya pasó). */
export const diasEntre = (desde: string, hasta: string) => Math.round((deClave(hasta).getTime() - deClave(desde).getTime()) / 86_400_000);

export const fechaLarga = (clave: string) => deClave(clave).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });

/**
 * El periodo que importa hoy: el abierto que está en curso; si no, el abierto que ya terminó (hay que cerrarlo);
 * si no, el próximo abierto. Los cerrados no cuentan.
 */
export function periodoVigente(periodos: PeriodoDelServidor[], hoy: string): PeriodoDelServidor | null {
  const abiertos = periodos.filter((p) => !p.cerrado).sort((a, b) => a.inicio.localeCompare(b.inicio));
  return (
    abiertos.find((p) => p.inicio <= hoy && hoy <= p.fin) ??
    abiertos.filter((p) => p.fin < hoy).at(-1) ??
    abiertos.find((p) => p.inicio > hoy) ??
    null
  );
}

/** Días a mostrar en la grilla de un mes, de lunes a domingo (null = casilla vacía). */
export function diasDelMes(anio: number, mes: number): (Date | null)[] {
  const primero = new Date(anio, mes, 1);
  const vacios = (primero.getDay() + 6) % 7; // lunes = 0
  const total = new Date(anio, mes + 1, 0).getDate();
  return [...Array.from({ length: vacios }, () => null), ...Array.from({ length: total }, (_, i) => new Date(anio, mes, i + 1))];
}

/** Días antes del fin en que aparece el recordatorio de cierre. */
export const AVISO_FIN_DIAS = 14;
