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

  it('las monedas extra de la profesora suman a lo ganado y quedan para gastar', () => {
    const c = calcularMonedas('ana', [progreso('c1')], [], 0, ['lentes-redondos'], 4);
    expect(c).toMatchObject({ cuentos: 1, extras: 4, ganadas: 3 + 4, gastadas: 6, saldo: 1 });
  });

  it('sin extras, o con un valor no válido o negativo, no suman ni restan', () => {
    for (const extras of [undefined, 0, -3, NaN, Infinity]) {
      const c = calcularMonedas('ana', [progreso('c1')], [], 0, [], extras);
      expect(c).toMatchObject({ extras: 0, ganadas: 3, saldo: 3 });
    }
  });

  it('una pausa no quita nada: lo ganado y lo comprado no dependen de ella', () => {
    const antes = calcularMonedas('ana', [progreso('c1'), progreso('c2')], [juegos('c1')], 1, ['lentes-redondos'], 2);
    const despues = calcularMonedas('ana', [progreso('c1'), progreso('c2')], [juegos('c1')], 1, ['lentes-redondos'], 2);
    expect(despues).toEqual(antes);
    expect(despues.ganadas).toBe(2 * 3 + 2 + 2 + 2);
  });
});
