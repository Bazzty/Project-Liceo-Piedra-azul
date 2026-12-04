import { describe, expect, it } from 'vitest';
import { unidadAbierta } from './unidades';

// act-puma y cuento-mi-mama son de la unidad 1; act-mesa y act-lila, de la 2.
const sinAvance = new Set<string>();

describe('unidadAbierta', () => {
  it('un cuento sin unidad siempre está abierto', () => {
    expect(unidadAbierta({ unidadesAbiertas: ['u1'] }, 'cuento-suelto', sinAvance)).toBe(true);
    expect(unidadAbierta({ unidadesAbiertas: ['u1'] }, undefined, sinAvance)).toBe(true);
  });

  it('un alumno sin unidadesAbiertas lo ve todo abierto', () => {
    expect(unidadAbierta({}, 'act-mesa', sinAvance)).toBe(true);
    expect(unidadAbierta(undefined, 'act-mesa', sinAvance)).toBe(true);
  });

  it('abre si la unidad está incluida y cierra si no', () => {
    expect(unidadAbierta({ unidadesAbiertas: ['u1'] }, 'act-puma', sinAvance)).toBe(true);
    expect(unidadAbierta({ unidadesAbiertas: ['u1'] }, 'act-mesa', sinAvance)).toBe(false);
  });

  it('una unidad cerrada se abre si el niño ya avanzó en algún cuento de ella', () => {
    expect(unidadAbierta({ unidadesAbiertas: ['u1'] }, 'act-mesa', new Set(['act-lila']))).toBe(true);
  });

  it('el avance en otra unidad no abre ésta', () => {
    expect(unidadAbierta({ unidadesAbiertas: ['u1'] }, 'act-mesa', new Set(['act-puma']))).toBe(false);
  });
});
