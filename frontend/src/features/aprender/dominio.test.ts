import { describe, expect, it } from 'vitest';
import type { Registro } from '@/types';
import { estrellasDeCuento, estrellasDeNivel } from './dominio';

const reg = (dia: number, aciertos: number, total: number, cuentoId = 'act-puma', hora = 10): Registro => ({
  alumnoId: 'a1',
  tipo: 'actividad',
  cuentoId,
  aciertos,
  total,
  detalle: '',
  lugar: 'liceo',
  fecha: new Date(2026, 5, dia, hora, 0).toISOString(),
});

describe('estrellasDeCuento', () => {
  it('sin registros no hay estrellas', () => {
    expect(estrellasDeCuento([], 'act-puma')).toBe(0);
  });

  it('dos sesiones el mismo día valen una estrella', () => {
    expect(estrellasDeCuento([reg(1, 4, 5, 'act-puma', 9), reg(1, 5, 5, 'act-puma', 16)], 'act-puma')).toBe(1);
  });

  it('cada día distinto suma una estrella', () => {
    expect(estrellasDeCuento([reg(1, 5, 5), reg(2, 5, 5), reg(3, 4, 5)], 'act-puma')).toBe(3);
  });

  it('cuatro días siguen siendo tres estrellas', () => {
    expect(estrellasDeCuento([reg(1, 5, 5), reg(2, 5, 5), reg(3, 5, 5), reg(4, 5, 5)], 'act-puma')).toBe(3);
  });

  it('con 70 % no cuenta y con 80 % sí', () => {
    expect(estrellasDeCuento([reg(1, 7, 10)], 'act-puma')).toBe(0);
    expect(estrellasDeCuento([reg(1, 8, 10)], 'act-puma')).toBe(1);
  });

  it('no cuenta lo de otro cuento, lo que no es actividad ni las sesiones sin juegos', () => {
    const lectura: Registro = { ...reg(2, 5, 5), tipo: 'lectura' };
    expect(estrellasDeCuento([reg(1, 5, 5, 'act-mesa'), lectura, reg(3, 0, 0)], 'act-puma')).toBe(0);
  });
});

describe('estrellasDeNivel', () => {
  it('es el promedio hacia abajo de las estrellas de sus cuentos', () => {
    const registros = [reg(1, 5, 5, 'a'), reg(2, 5, 5, 'a'), reg(3, 5, 5, 'a'), reg(1, 5, 5, 'b')];
    expect(estrellasDeNivel(registros, ['a', 'b'])).toBe(2);
    expect(estrellasDeNivel(registros, ['a', 'b', 'c'])).toBe(1);
  });

  it('sin cuentos no hay estrellas', () => {
    expect(estrellasDeNivel([reg(1, 5, 5)], [])).toBe(0);
  });
});
