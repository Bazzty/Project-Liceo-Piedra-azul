import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TableroDelServidor } from '@/api/alumno';
import { db } from '@/db/db';
import { fusionarProgresos, guardarTableroDelServidor } from '@/sync/datosAlumno';
import { tableroPrincipalDe, tablerosDe } from '@/api/tableros';

beforeEach(async () => {
  await Promise.all([db.progresos.clear(), db.tableros.clear(), db.pictogramas.clear()]);
});

describe('fusionarProgresos', () => {
  it('agrega lo que solo tiene el servidor', async () => {
    await fusionarProgresos('est-1', [{ cuento: 'c1', completado: true, pagina_actual: 3, ultimo_acceso_at: '2026-12-02T10:00:00Z' }]);
    expect(await db.progresos.toArray()).toMatchObject([{ alumnoId: 'est-1', cuentoId: 'c1', completado: true, paginaActual: 3 }]);
  });

  it('completado = local O servidor (nunca se descompleta), con la página más avanzada', async () => {
    await db.progresos.add({ alumnoId: 'est-1', cuentoId: 'c1', completado: true, paginaActual: 2, fechaUltimoAcceso: '2026-12-01T10:00:00Z' });
    await db.progresos.add({ alumnoId: 'est-1', cuentoId: 'c2', completado: false, fechaUltimoAcceso: '2026-12-01T10:00:00Z' });
    await fusionarProgresos('est-1', [
      { cuento: 'c1', completado: false, pagina_actual: 1, ultimo_acceso_at: '2026-12-02T10:00:00Z' },
      { cuento: 'c2', completado: true, pagina_actual: null, ultimo_acceso_at: '2026-12-02T10:00:00Z' },
    ]);
    const filas = await db.progresos.toArray();
    expect(filas.find((p) => p.cuentoId === 'c1')).toMatchObject({ completado: true, paginaActual: 2, fechaUltimoAcceso: '2026-12-02T10:00:00Z' });
    expect(filas.find((p) => p.cuentoId === 'c2')).toMatchObject({ completado: true });
  });

  it('no toca el progreso de otros niños', async () => {
    await db.progresos.add({ alumnoId: 'otro', cuentoId: 'c1', completado: false, fechaUltimoAcceso: '2026-12-01T10:00:00Z' });
    await fusionarProgresos('est-1', [{ cuento: 'c1', completado: true, pagina_actual: null, ultimo_acceso_at: '2026-12-02T10:00:00Z' }]);
    expect((await db.progresos.where('alumnoId').equals('otro').toArray())[0].completado).toBe(false);
  });
});

describe('guardarTableroDelServidor', () => {
  const arbol: TableroDelServidor = {
    id: 'tab-1',
    nombre: 'Mi tablero',
    es_plantilla: false,
    volver_al_elegir: true,
    actualizado_at: null,
    celdas: [{ orden: 1, tipo: 'palabra', pictograma: 'pic-nuevo', imagen: '/p/nuevo.png', texto_mostrado: 'Nuevo', texto_hablado: null, categoria: 'basicas', es_nucleo: false, audio_path: null, audio_texto: null }],
  };

  it('queda como el tablero principal del niño y agrega los dibujos que faltaban', async () => {
    await guardarTableroDelServidor('est-1', arbol);
    expect((await tableroPrincipalDe('est-1'))?.id).toBe('tab-1');
    expect((await tablerosDe('est-1'))?.todos).toHaveLength(1);
    expect(await db.pictogramas.get('pic-nuevo')).toMatchObject({ palabra: 'Nuevo', imagenUrl: '/p/nuevo.png' });
  });

  it('reemplaza el tablero anterior del niño sin tocar a otros ni pisar dibujos que ya había', async () => {
    await db.pictogramas.put({ id: 'pic-nuevo', palabra: 'Original', categoria: 'basicas', imagenUrl: '/p/original.png', esFotoReal: false });
    await db.tableros.bulkPut([
      { id: 'viejo', nombre: 'Viejo', esPlantilla: false, alumnoId: 'est-1', principal: true, celdas: [] },
      { id: 'de-otro', nombre: 'Otro', esPlantilla: false, alumnoId: 'otro', principal: true, celdas: [] },
    ]);
    await guardarTableroDelServidor('est-1', arbol);
    expect((await db.tableros.where('alumnoId').equals('est-1').toArray()).map((t) => t.id)).toEqual(['tab-1']);
    expect(await db.tableros.get('de-otro')).toBeTruthy();
    expect((await db.pictogramas.get('pic-nuevo'))?.palabra).toBe('Original');
  });
});
