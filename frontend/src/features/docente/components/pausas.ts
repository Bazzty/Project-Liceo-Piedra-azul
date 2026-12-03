/** Cálculos de fechas del panel docente para pausas, conducta y reconocimientos. Todo en hora local del navegador. */

export const MIN_PAUSA = 5;
export const MAX_PAUSA = 1440;

/** Minutos desde `ahora` hasta las 23:59 de hoy (hora local), entre 5 y 1440 (los límites que acepta el servidor). */
export const minutosHastaFinDelDia = (ahora: Date = new Date()): number => {
  const fin = new Date(ahora);
  fin.setHours(23, 59, 0, 0);
  const minutos = Math.ceil((fin.getTime() - ahora.getTime()) / 60_000);
  return Math.min(MAX_PAUSA, Math.max(MIN_PAUSA, minutos));
};

const mismoDia = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const horaLocal = (d: Date): string => d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });

/** True si la pausa (ISO) sigue vigente. */
export const pausaVigente = (hasta: string | null, ahora: Date = new Date()): boolean => hasta !== null && new Date(hasta).getTime() > ahora.getTime();

/** "las 14:30" si es hoy; "el 3 de diciembre a las 09:00" si es otro día. */
export const hastaCuando = (iso: string, ahora: Date = new Date()): string => {
  const d = new Date(iso);
  if (mismoDia(d, ahora)) return `las ${horaLocal(d)}`;
  return `el ${d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })} a las ${horaLocal(d)}`;
};

/** Fecha y hora legibles: "3 de noviembre de 2026, 14:30". */
export const fechaYHora = (iso: string): string => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })}, ${horaLocal(d)}`;
};

/** Valor para <input type="datetime-local"> en hora local (AAAA-MM-DDTHH:MM). */
export const aValorLocal = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Del valor de <input type="datetime-local"> (hora local) al ISO que pide el servidor; null si no es una fecha válida. */
export const deValorLocalAIso = (valor: string): string | null => {
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const esHoy = (iso: string, ahora: Date = new Date()): boolean => mismoDia(new Date(iso), ahora);

/** Un reconocimiento se puede deshacer hasta 10 minutos después de darlo. */
export const puedeDeshacer = (iso: string, ahora: Date = new Date()): boolean => ahora.getTime() - new Date(iso).getTime() < 10 * 60_000;
