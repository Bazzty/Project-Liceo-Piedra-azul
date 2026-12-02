import { describe, expect, it } from 'vitest';
import { calcularMonedas } from '@/features/tienda/monedas';
import type { Progreso, Registro } from '@/types';

const progreso = (cuentoId: string, completado = true, alumnoId = 'ana'): Progreso => ({
  alumnoId,
  cuentoId,
  completado,
  fechaUltimoAcceso: '2026-11-01T10:00:00.000Z',
});
const juegos = (cuentoId: string, fecha = '2026-11-02T10:00:00.000Z', alumnoId = 'ana', aciertos = 2): Registro => ({
  alumnoId,
  tipo: 'actividad',
  aciertos,
  cuentoId,
  detalle: 'Jugó',
  lugar: 'casa',
  fecha,
});

describe('calcularMonedas', () => {
  it('da monedas por esfuerzo: 3 por cuento leído, 2 por cuento con juegos y 2 por tarea hecha', () => {
    const c = calcularMonedas('ana', [progreso('c1'), progreso('c2')], [juegos('c1')], 1, []);
    expect(c).toMatchObject({ cuentos: 2, actividades: 1, tareas: 1, ganadas: 2 * 3 + 2 + 2, saldo: 10 });
  });

  it('repetir el mismo cuento no da monedas otra vez, ni cuentan los cuentos sin terminar', () => {
    const c = calcularMonedas('ana', [progreso('c1'), progreso('c1'), progreso('c2', false)], [juegos('c1'), juegos('c1')], 0, []);
    expect(c.ganadas).toBe(3 + 2);
  });

  it('los juegos sin ningún acierto propio no dan monedas', () => {
    const c = calcularMonedas('ana', [], [juegos('c1', undefined, 'ana', 0), juegos('c2', undefined, 'ana', 1)], 0, []);
    expect(c).toMatchObject({ actividades: 1, ganadas: 2 });
  });

  it('solo cuenta lo del niño y descuenta lo que compró', () => {
    const c = calcularMonedas('ana', [progreso('c1'), progreso('c2'), progreso('c3', true, 'beto')], [], 0, ['lentes-redondos']);
    expect(c).toMatchObject({ ganadas: 6, gastadas: 6, saldo: 0 });
  });

  it('el saldo nunca queda negativo', () => {
    expect(calcularMonedas('ana', [], [], 0, ['color-cafe']).saldo).toBe(0);
  });
});
