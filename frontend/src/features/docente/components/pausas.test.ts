import { afterEach, describe, expect, it, vi } from 'vitest';
import { aValorLocal, deValorLocalAIso, hastaCuando, minutosHastaFinDelDia, puedeDeshacer, pausaVigente } from '@/features/docente/components/pausas';

describe('pausas (fechas locales)', () => {
  afterEach(() => vi.useRealTimers());

  it('minutosHastaFinDelDia cuenta hasta las 23:59 locales', () => {
    expect(minutosHastaFinDelDia(new Date(2026, 11, 2, 10, 0, 0))).toBe(839);
    expect(minutosHastaFinDelDia(new Date(2026, 11, 2, 14, 30, 30))).toBe(569);
  });

  it('respeta el mínimo de 5 minutos tarde en la noche', () => {
    expect(minutosHastaFinDelDia(new Date(2026, 11, 2, 23, 58, 0))).toBe(5);
    expect(minutosHastaFinDelDia(new Date(2026, 11, 2, 23, 59, 30))).toBe(5);
  });

  it('nunca pasa de 1440 minutos', () => {
    expect(minutosHastaFinDelDia(new Date(2026, 11, 2, 0, 0, 0))).toBe(1439);
  });

  it('usa la hora del sistema simulada si no se le pasa una', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 22, 0, 0));
    expect(minutosHastaFinDelDia()).toBe(119);
  });

  it('pausaVigente compara con ahora', () => {
    const ahora = new Date(2026, 11, 2, 10, 0, 0);
    expect(pausaVigente(null, ahora)).toBe(false);
    expect(pausaVigente(new Date(2026, 11, 2, 9, 59).toISOString(), ahora)).toBe(false);
    expect(pausaVigente(new Date(2026, 11, 2, 10, 1).toISOString(), ahora)).toBe(true);
  });

  it('hastaCuando muestra solo la hora local si es hoy y la fecha si es otro día', () => {
    const ahora = new Date(2026, 11, 2, 10, 0, 0);
    expect(hastaCuando(new Date(2026, 11, 2, 14, 5).toISOString(), ahora)).toBe('las 14:05');
    expect(hastaCuando(new Date(2026, 11, 3, 9, 0).toISOString(), ahora)).toBe('el 3 de diciembre a las 09:00');
  });

  it('el valor de datetime-local ida y vuelta conserva la hora local', () => {
    const d = new Date(2026, 11, 2, 7, 5);
    expect(aValorLocal(d)).toBe('2026-12-02T07:05');
    expect(deValorLocalAIso('2026-12-02T07:05')).toBe(d.toISOString());
    expect(deValorLocalAIso('')).toBeNull();
  });

  it('puedeDeshacer: solo dentro de 10 minutos', () => {
    const ahora = new Date(2026, 11, 2, 10, 0, 0);
    expect(puedeDeshacer(new Date(2026, 11, 2, 9, 51).toISOString(), ahora)).toBe(true);
    expect(puedeDeshacer(new Date(2026, 11, 2, 9, 50).toISOString(), ahora)).toBe(false);
  });
});
