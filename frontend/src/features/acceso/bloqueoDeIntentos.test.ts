import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  estaBloqueado,
  leerBloqueo,
  MAX_INTENTOS,
  registrarFallo,
  reiniciarBloqueo,
  segundosRestantes,
  SEGUNDOS_BLOQUEO,
} from '@/features/acceso/bloqueoDeIntentos';

describe('bloqueoDeIntentos', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('los fallos se acumulan sin bloquear antes del máximo', () => {
    for (let i = 1; i < MAX_INTENTOS; i++) registrarFallo();
    expect(leerBloqueo()).toEqual({ intentos: MAX_INTENTOS - 1, bloqueadoHasta: null });
    expect(estaBloqueado()).toBe(false);
  });

  it('al quinto fallo bloquea por 30 segundos', () => {
    for (let i = 0; i < MAX_INTENTOS; i++) registrarFallo();
    expect(estaBloqueado()).toBe(true);
    expect(segundosRestantes()).toBe(SEGUNDOS_BLOQUEO);
  });

  it('pasa el tiempo y se desbloquea', () => {
    for (let i = 0; i < MAX_INTENTOS; i++) registrarFallo();
    vi.advanceTimersByTime(10_000);
    expect(segundosRestantes()).toBe(20);
    vi.advanceTimersByTime(20_000);
    expect(estaBloqueado()).toBe(false);
    expect(segundosRestantes()).toBe(0);
  });

  it('acertar reinicia los intentos', () => {
    registrarFallo();
    registrarFallo();
    reiniciarBloqueo();
    expect(leerBloqueo()).toEqual({ intentos: 0, bloqueadoHasta: null });
  });

  it('un JSON corrupto no rompe y parte de cero', () => {
    localStorage.setItem('acceso.bloqueo', '{no es json');
    expect(leerBloqueo()).toEqual({ intentos: 0, bloqueadoHasta: null });
    expect(estaBloqueado()).toBe(false);
    expect(registrarFallo().intentos).toBe(1);
  });

  it('sobrevive a una recarga: el estado se lee otra vez desde localStorage', () => {
    for (let i = 0; i < MAX_INTENTOS; i++) registrarFallo();
    const antes = leerBloqueo();
    // "Recarga": no queda nada en memoria, solo lo guardado.
    expect(JSON.parse(localStorage.getItem('acceso.bloqueo') as string)).toEqual(antes);
    expect(estaBloqueado()).toBe(true);
  });

  it('sin localStorage disponible no lanza errores', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => registrarFallo()).not.toThrow();
    expect(leerBloqueo().intentos).toBe(0);
    getItem.mockRestore();
    setItem.mockRestore();
  });
});
