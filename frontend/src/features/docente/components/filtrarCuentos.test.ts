import { describe, expect, it } from 'vitest';
import type { Cuento } from '@/types';
import { agruparPorTema, coincideConBusqueda, filtrarCuentos, hayFiltro, SIN_FILTRO, temasDe } from './filtrarCuentos';

const animales = { id: 'a', nombre: 'Animales' };
const comida = { id: 'c', nombre: 'Comida' };

const cuento = (extra: Partial<Cuento>): Cuento => ({
  id: 'x',
  nivelId: 'nivel-a',
  titulo: 'Título',
  descripcion: '',
  estado: 'publicado',
  fechaCreacion: '2026-01-01T00:00:00.000Z',
  paginas: [],
  ...extra,
});

describe('filtrarCuentos', () => {
  const lista = [
    cuento({ id: '1', titulo: 'El pingüino', temas: [animales], autor: { id: 'u', nombre: 'Josefa Peña' }, paginas: [{ numeroPagina: 1, textoCompleto: 'Come pan', palabras: [{ texto: 'pan' }] }] }),
    cuento({ id: '2', titulo: 'Sopa', temas: [comida, animales], tipo: 'actividad' }),
    cuento({ id: '3', titulo: 'Sin nada', origen: 'local' }),
  ];

  it('ignora tildes, mayúsculas y orden de las palabras', () => {
    expect(coincideConBusqueda(lista[0], 'PINGUINO')).toBe(true);
    expect(coincideConBusqueda(lista[0], 'pena josefa')).toBe(true);
    expect(coincideConBusqueda(lista[0], 'pan')).toBe(true);
    expect(coincideConBusqueda(lista[0], 'sopa')).toBe(false);
    expect(coincideConBusqueda(lista[0], '   ')).toBe(true);
  });

  it('combina texto, tema y tipo (una actividad local cuenta como actividad)', () => {
    expect(filtrarCuentos(lista, { ...SIN_FILTRO, temaId: 'a' }).map((c) => c.id)).toEqual(['1', '2']);
    expect(filtrarCuentos(lista, { ...SIN_FILTRO, tipo: 'actividad' }).map((c) => c.id)).toEqual(['2', '3']);
    expect(filtrarCuentos(lista, { texto: 'sopa', temaId: 'a', tipo: 'actividad' }).map((c) => c.id)).toEqual(['2']);
    expect(hayFiltro(SIN_FILTRO)).toBe(false);
    expect(hayFiltro({ ...SIN_FILTRO, tipo: 'cuento' })).toBe(true);
  });

  it('lista los temas en uso y agrupa cada cuento una sola vez', () => {
    expect(temasDe(lista).map((t) => t.nombre).sort()).toEqual(['Animales', 'Comida']);
    const grupos = agruparPorTema(lista);
    expect(grupos.map((g) => [g.tema?.nombre ?? null, g.cuentos.map((c) => c.id)])).toEqual([
      ['Animales', ['1', '2']],
      [null, ['3']],
    ]);
    expect(agruparPorTema(lista, 'c').map((g) => [g.tema?.nombre ?? null, g.cuentos.map((c) => c.id)])).toEqual([
      ['Animales', ['1']],
      ['Comida', ['2']],
      [null, ['3']],
    ]);
  });
});
