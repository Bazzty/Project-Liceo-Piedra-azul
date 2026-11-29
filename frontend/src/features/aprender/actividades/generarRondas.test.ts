import { describe, expect, it } from 'vitest';
import { generarRondas, primeraSilaba, reducirRonda, type Ronda } from '@/features/aprender/actividades/generarRondas';
import { CUENTOS_KINDER } from '@/mocks/cuentosKinder';
import type { Cuento, CuentoPalabra } from '@/types';

describe('primeraSilaba', () => {
  it.each([
    ['mesa', 'me'],
    ['Sapo', 'sa'],
    ['árbol', 'á'],
    ['plato', 'pla'],
  ])('%s → %s', (palabra, silaba) => {
    expect(primeraSilaba(palabra)).toBe(silaba);
  });
});

describe('generarRondas', () => {
  const [cuento, ...otros] = CUENTOS_KINDER;

  it('arma a lo más 5 rondas, y siempre las mismas para el mismo cuento y vuelta', () => {
    const rondas = generarRondas(cuento, otros, 0);

    expect(rondas.length).toBeGreaterThan(0);
    expect(rondas.length).toBeLessThanOrEqual(5);
    expect(generarRondas(cuento, otros, 0)).toEqual(rondas);
    expect(generarRondas(cuento, otros, 1)).not.toEqual(rondas);
  });

  it('la respuesta correcta siempre está entre las opciones', () => {
    for (let vuelta = 0; vuelta < 10; vuelta += 1) {
      for (const r of generarRondas(cuento, otros, vuelta)) {
        if (r.tipo === 'escucha' || r.tipo === 'lee') expect(r.opciones.map((o) => o.texto)).toContain(r.meta.texto);
        if (r.tipo === 'sonido') expect(r.opciones).toContain(r.correcta);
        if (r.tipo === 'completa') expect(r.opciones.map((o) => o.texto)).toContain(r.palabras[r.hueco].texto);
      }
    }
  });

  it('sin palabras con imagen no inventa rondas', () => {
    const vacio = { ...cuento, paginas: [] };
    expect(generarRondas(vacio, [], 0)).toEqual([]);
  });
});

const palabra = (texto: string, silabas?: string[]): CuentoPalabra => ({
  texto,
  pictogramaUrl: `/p/${texto}.png`,
  ...(silabas ? { silabas: silabas.map((t) => ({ texto: t, audioUrl: '' })) } : {}),
});

const cuentoDePrueba = (conSilabas: boolean): Cuento => ({
  id: 'c-prueba',
  nivelId: 'n',
  titulo: 'Prueba',
  descripcion: '',
  paginas: [
    { numeroPagina: 1, textoCompleto: 'la mesa roja', palabras: [palabra('la'), palabra('mesa', conSilabas ? ['me', 'sa'] : undefined), palabra('roja', conSilabas ? ['ro', 'ja'] : undefined)] },
    { numeroPagina: 2, textoCompleto: 'el sol sale', palabras: [palabra('sol'), palabra('sale'), palabra('luna')] },
    { numeroPagina: 3, textoCompleto: 'un gato', palabras: [palabra('gato', conSilabas ? ['ga', 'to'] : undefined), palabra('perro')] },
  ],
}) as Cuento;

const todas = (cuento: Cuento, dificiles: string[] = []) => Array.from({ length: 8 }, (_, v) => generarRondas(cuento, [], v, dificiles)).flat();

describe('rondas nuevas: arma y cuenta', () => {
  it('«arma» aparece con palabras de 2 sílabas, con la mezcla distinta del orden, y no sin sílabas', () => {
    const armas = todas(cuentoDePrueba(true)).filter((r): r is Extract<Ronda, { tipo: 'arma' }> => r.tipo === 'arma');
    expect(armas.length).toBeGreaterThan(0);
    for (const r of armas) {
      expect(r.silabas.length).toBeGreaterThanOrEqual(2);
      expect(r.mezcla.map((s) => s.texto).sort()).toEqual(r.silabas.map((s) => s.texto).sort());
      expect(r.mezcla.map((s) => s.texto)).not.toEqual(r.silabas.map((s) => s.texto));
    }
    expect(todas(cuentoDePrueba(false)).some((r) => r.tipo === 'arma')).toBe(false);
  });

  it('«arma» prefiere las palabras difíciles', () => {
    const armas = todas(cuentoDePrueba(true), ['gato']).filter((r) => r.tipo === 'arma');
    expect(armas.length).toBeGreaterThan(0);
    expect(armas.every((r) => r.tipo === 'arma' && r.meta.texto === 'gato')).toBe(true);
  });

  it('«cuenta» trae la cantidad correcta de palabras y opciones ordenadas que la incluyen', () => {
    const cuentas = todas(cuentoDePrueba(true)).filter((r): r is Extract<Ronda, { tipo: 'cuenta' }> => r.tipo === 'cuenta');
    expect(cuentas.length).toBeGreaterThan(0);
    for (const r of cuentas) {
      expect(r.correcta).toBe(r.palabras.length);
      expect(r.opciones).toContain(r.correcta);
      expect(r.opciones).toHaveLength(3);
      expect(r.opciones).toEqual([...r.opciones].sort((a, b) => a - b));
      expect(r.opciones.every((n) => n >= 1 && n <= 6)).toBe(true);
    }
  });

  it('mismo cuento y vuelta dan las mismas rondas, empiezan con «escucha» y son a lo más 5', () => {
    const cuento = cuentoDePrueba(true);
    for (let v = 0; v < 6; v += 1) {
      const rondas = generarRondas(cuento, [], v);
      expect(rondas).toEqual(generarRondas(cuento, [], v));
      expect(rondas[0].tipo).toBe('escucha');
      expect(rondas.length).toBeLessThanOrEqual(5);
    }
  });

  it('reducirRonda deja «cuenta» con 2 opciones (la correcta incluida) y «arma» igual', () => {
    const cuenta = todas(cuentoDePrueba(true)).find((r) => r.tipo === 'cuenta') as Extract<Ronda, { tipo: 'cuenta' }>;
    const reducida = reducirRonda(cuenta) as Extract<Ronda, { tipo: 'cuenta' }>;
    expect(reducida.opciones).toHaveLength(2);
    expect(reducida.opciones).toContain(cuenta.correcta);
    const arma = todas(cuentoDePrueba(true)).find((r) => r.tipo === 'arma') as Ronda;
    expect(reducirRonda(arma)).toEqual(arma);
  });
});
