import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alumno } from '@/types';
import { estaEnPausa, useEnPausa } from '@/shared/pausas';

const datos = vi.hoisted(() => ({ alumno: undefined as unknown }));
vi.mock('@/api', () => ({ useAlumno: () => datos.alumno }));

const AHORA = new Date('2026-12-02T10:00:00.000Z');
const conPausas = (pausas: Alumno['pausas']) => ({ id: 'ana', nombre: 'Ana', pausas }) as Alumno;

describe('estaEnPausa', () => {
  const ahora = AHORA.getTime();
  it('solo está en pausa con una fecha válida en el futuro', () => {
    expect(estaEnPausa('2026-12-02T10:00:01.000Z', ahora)).toBe(true);
    expect(estaEnPausa('2026-12-02T10:00:00.000Z', ahora)).toBe(false);
    expect(estaEnPausa('2026-12-01T10:00:00.000Z', ahora)).toBe(false);
  });
  it('sin fecha o con una fecha rara no hay pausa', () => {
    expect(estaEnPausa(null, ahora)).toBe(false);
    expect(estaEnPausa(undefined, ahora)).toBe(false);
    expect(estaEnPausa('', ahora)).toBe(false);
    expect(estaEnPausa('mañana', ahora)).toBe(false);
  });
});

describe('useEnPausa', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
    datos.alumno = undefined;
  });
  afterEach(() => vi.useRealTimers());

  it('sin pausas o sin alumno no hay pausa ni temporizador', () => {
    expect(renderHook(() => useEnPausa('ana', 'tienda')).result.current).toBe(false);
    datos.alumno = conPausas(null);
    expect(renderHook(() => useEnPausa('ana', 'juegos')).result.current).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('distingue la tienda de los juegos', () => {
    datos.alumno = conPausas({ tienda: '2026-12-02T10:05:00.000Z', juegos: null });
    expect(renderHook(() => useEnPausa('ana', 'tienda')).result.current).toBe(true);
    expect(renderHook(() => useEnPausa('ana', 'juegos')).result.current).toBe(false);
  });

  it('una pausa ya vencida no cuenta', () => {
    datos.alumno = conPausas({ tienda: '2026-12-02T09:00:00.000Z', juegos: null });
    const { result } = renderHook(() => useEnPausa('ana', 'tienda'));
    expect(result.current).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('al vencer vuelve a false sola, con un solo temporizador (sin revisar cada segundo)', () => {
    datos.alumno = conPausas({ tienda: '2026-12-02T10:05:00.000Z', juegos: null });
    const { result } = renderHook(() => useEnPausa('ana', 'tienda'));
    expect(result.current).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    act(() => vi.advanceTimersByTime(4 * 60_000));
    expect(result.current).toBe(true);

    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('limpia el temporizador al desmontar', () => {
    datos.alumno = conPausas({ tienda: '2026-12-02T10:05:00.000Z', juegos: null });
    const { unmount } = renderHook(() => useEnPausa('ana', 'tienda'));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('si la docente quita la pausa, se levanta al instante y no queda temporizador', () => {
    datos.alumno = conPausas({ tienda: '2026-12-02T10:05:00.000Z', juegos: null });
    const { result, rerender } = renderHook(() => useEnPausa('ana', 'tienda'));
    expect(result.current).toBe(true);
    datos.alumno = conPausas({ tienda: null, juegos: null });
    rerender();
    expect(result.current).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
