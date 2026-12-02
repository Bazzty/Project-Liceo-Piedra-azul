import { describe, expect, it, vi } from 'vitest';
import { COLORES, factorDePresion, pintarTrazo, TAMANOS, type Trazo } from '@/shared/components/calma/lienzo';

const ctxFalso = () =>
  ({ beginPath: vi.fn(), moveTo: vi.fn(), quadraticCurveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn(), lineWidth: 0, globalCompositeOperation: 'source-over' }) as unknown as CanvasRenderingContext2D & {
    quadraticCurveTo: ReturnType<typeof vi.fn>;
    arc: ReturnType<typeof vi.fn>;
  };

describe('lienzo', () => {
  it('hay ocho colores suaves y tres pinceles', () => {
    expect(COLORES).toHaveLength(8);
    expect(new Set(COLORES.map((c) => c.valor)).size).toBe(8);
    expect(TAMANOS.map((t) => t.id)).toEqual(['fino', 'medio', 'grueso']);
  });

  it('la presión solo cambia el grosor con lápiz', () => {
    expect(factorDePresion('touch', 0.9)).toBe(1);
    expect(factorDePresion('mouse', 0.5)).toBe(1);
    expect(factorDePresion('pen', 0.5)).toBeCloseTo(0.85);
    expect(factorDePresion('pen', 0)).toBe(1);
  });

  it('un toque suelto es un punto; un trazo se dibuja con curvas suaves', () => {
    const base = { color: '#4f86b8', tamano: 14, borrar: false };
    const punto = ctxFalso();
    pintarTrazo(punto, { ...base, puntos: [{ x: 5, y: 5, p: 1 }] } as Trazo);
    expect(punto.arc).toHaveBeenCalled();

    const linea = ctxFalso();
    pintarTrazo(linea, { ...base, puntos: [{ x: 0, y: 0, p: 1 }, { x: 10, y: 5, p: 1 }, { x: 20, y: 0, p: 1 }] } as Trazo);
    expect(linea.quadraticCurveTo).toHaveBeenCalledTimes(2);
  });

  it('la goma borra (destination-out) y vuelve al modo normal al terminar', () => {
    const ctx = ctxFalso();
    const modos: string[] = [];
    Object.defineProperty(ctx, 'globalCompositeOperation', { set: (v: string) => modos.push(v), get: () => 'source-over' });
    pintarTrazo(ctx, { color: '#000', tamano: 14, borrar: true, puntos: [{ x: 0, y: 0, p: 1 }, { x: 9, y: 9, p: 1 }] });
    expect(modos).toContain('destination-out');
    expect(modos[modos.length - 1]).toBe('source-over');
  });
});
