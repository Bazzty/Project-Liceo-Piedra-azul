// Debe ir antes que Dexie: pone una IndexedDB en memoria (jsdom no trae una).
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { sembrarContenido } from '@/mocks/seed';
import { reorganizarLeer } from '@/mocks/reorganizarLeer';
import { UNIDAD_DE_CUENTO } from '@/shared/config/unidades';

const TABLAS = ['alumnos', 'niveles', 'pictogramas', 'cuentos', 'progresos', 'registros', 'misCuentos', 'categorias', 'tableros'] as const;

describe('reorganizarLeer', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await Promise.all(TABLAS.map((t) => db.table(t).clear()));
  });

  it('sembrar dos veces deja la misma cantidad de cuentos y sin cuento-mochila', async () => {
    await sembrarContenido();
    const primera = await db.cuentos.count();
    await sembrarContenido();
    expect(await db.cuentos.count()).toBe(primera);
    expect(await db.cuentos.get('cuento-mochila')).toBeUndefined();
  });

  it('mueve cuento-auto-ana a vocales y cuento-escuela a palabras', async () => {
    await sembrarContenido();
    expect((await db.cuentos.get('cuento-auto-ana'))?.nivelId).toBe('nivel-vocales');
    expect((await db.cuentos.get('cuento-escuela'))?.nivelId).toBe('nivel-c');
  });

  it('conserva el progreso y los registros existentes', async () => {
    await sembrarContenido();
    const fecha = '2026-01-02T00:00:00.000Z';
    await db.progresos.bulkAdd([
      { alumnoId: 'a1', cuentoId: 'act-lana', completado: true, paginaActual: 1, fechaUltimoAcceso: fecha },
      { alumnoId: 'a1', cuentoId: 'cuento-auto-ana', completado: false, paginaActual: 1, fechaUltimoAcceso: fecha },
    ]);
    await db.registros.add({ alumnoId: 'a1', tipo: 'sesion', detalle: 'Sesión', lugar: 'liceo', fecha });
    const antes = { p: await db.progresos.toArray(), r: await db.registros.toArray() };

    await sembrarContenido();

    expect(await db.progresos.toArray()).toEqual(antes.p);
    expect(await db.registros.toArray()).toEqual(antes.r);
  });

  it('no mueve cuento-escuela si tiene origen servidor', async () => {
    await sembrarContenido();
    await db.cuentos.update('cuento-escuela', { nivelId: 'nivel-b', origen: 'servidor' });
    await reorganizarLeer();
    expect((await db.cuentos.get('cuento-escuela'))?.nivelId).toBe('nivel-b');
  });

  it('no borra cuento-mochila si tiene fechaCambio', async () => {
    await sembrarContenido();
    const base = await db.cuentos.get('cuento-auto-ana');
    await db.cuentos.put({ ...base!, id: 'cuento-mochila', estado: 'en_revision', fechaCambio: '2026-01-01T00:00:00.000Z' });
    await reorganizarLeer();
    expect(await db.cuentos.get('cuento-mochila')).toBeDefined();
  });

  it('deja la sílaba NA de act-lana sin audioUrl', async () => {
    await sembrarContenido();
    const lana = await db.cuentos.get('act-lana');
    const silaba = lana?.paginas[0].palabras[0].silabas?.[1];
    expect(silaba?.texto).toBe('NA');
    expect(silaba?.audioUrl).toBeUndefined();
  });

  it('todo id de UNIDAD_DE_CUENTO existe entre los cuentos sembrados', async () => {
    await sembrarContenido();
    const ids = new Set((await db.cuentos.toArray()).map((c) => c.id));
    const faltan = Object.keys(UNIDAD_DE_CUENTO).filter((id) => !ids.has(id));
    expect(faltan).toEqual([]);
  });
});
