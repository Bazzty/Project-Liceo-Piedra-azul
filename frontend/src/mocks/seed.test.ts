// Debe ir antes que Dexie: pone una IndexedDB en memoria (jsdom no trae una).
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { seedDatabase } from '@/mocks/seed';

// Permite probar la app con y sin modo demo cambiando la constante.
const config = vi.hoisted(() => ({ demo: false }));
vi.mock('@/shared/config/demo', () => ({
  get DATOS_DEMO() {
    return config.demo;
  },
}));

const TABLAS = ['alumnos', 'niveles', 'pictogramas', 'cuentos', 'progresos', 'registros', 'misCuentos', 'categorias', 'tableros'] as const;

const contar = async () => Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await db.table(t).count()])));

describe('seedDatabase', () => {
  beforeEach(async () => {
    config.demo = false;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await Promise.all(TABLAS.map((t) => db.table(t).clear()));
  });

  it('sin modo demo deja el contenido y ningún alumno, progreso ni registro', async () => {
    await seedDatabase();

    expect(await db.niveles.count()).toBeGreaterThan(0);
    expect(await db.cuentos.count()).toBeGreaterThan(0);
    expect(await db.pictogramas.count()).toBeGreaterThan(0);
    expect(await db.categorias.count()).toBeGreaterThan(0);
    expect(await db.tableros.count()).toBeGreaterThan(0);
    expect(await db.alumnos.count()).toBe(0);
    expect(await db.progresos.count()).toBe(0);
    expect(await db.registros.count()).toBe(0);
  });

  it('correrla dos veces no duplica ni agrega nada', async () => {
    await seedDatabase();
    const primera = await contar();
    await seedDatabase();
    expect(await contar()).toEqual(primera);
  });

  it('no pierde alumnos, progresos ni registros que ya existían', async () => {
    await db.alumnos.bulkPut([{ id: 'alumno-real', nombre: 'Luz', apellido: '', temaId: 'suave', personajeId: 'oso', fechaCreacion: '2026-01-01T00:00:00.000Z' }]);
    await db.progresos.add({ alumnoId: 'alumno-real', cuentoId: 'cuento-auto-ana', completado: true, paginaActual: 1, fechaUltimoAcceso: '2026-01-02T00:00:00.000Z' });
    await db.registros.add({ alumnoId: 'alumno-real', tipo: 'sesion', detalle: 'Sesión en el liceo', lugar: 'liceo', fecha: '2026-01-02T10:00:00.000Z' });

    await seedDatabase();
    await seedDatabase();

    expect((await db.alumnos.toArray()).map((a) => a.id)).toEqual(['alumno-real']);
    expect(await db.progresos.count()).toBe(1);
    expect(await db.registros.count()).toBe(1);
    expect(await db.cuentos.get('cuento-auto-ana')).toBeDefined();
  });

  it('sigue quitando las fotos guardadas en versiones anteriores, también a alumnos reales', async () => {
    await db.alumnos.add({ id: 'alumno-real', nombre: 'Luz', apellido: '', temaId: 'suave', fechaCreacion: '', avatarUrl: 'data:image/png;base64,x' });
    await seedDatabase();
    expect((await db.alumnos.get('alumno-real'))?.avatarUrl).toBeUndefined();
  });

  it('con modo demo agrega los alumnos ficticios y conserva el contenido', async () => {
    config.demo = true;
    await seedDatabase();

    const ids = (await db.alumnos.toArray()).map((a) => a.id);
    expect(ids).toContain('estudiante-mateo');
    expect(ids).toHaveLength(6);
    expect(await db.registros.count()).toBeGreaterThan(0);
    expect(await db.cuentos.count()).toBeGreaterThan(0);
  });
});
