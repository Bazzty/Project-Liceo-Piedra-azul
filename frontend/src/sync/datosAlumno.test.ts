import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useReconocimientosDelServidor } from '@/sync/reconocimientosDelServidor';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';
import type { TableroDelServidor } from '@/api/alumno';
import { db } from '@/db/db';
import { fusionarProgresos, guardarTableroDelServidor, refrescarDatosDelAlumno } from '@/sync/datosAlumno';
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

describe('refrescarDatosDelAlumno por niño', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('un refresco en curso de un niño no impide el del siguiente', async () => {
    const respuestaDe = (cuerpo: unknown) => Promise.resolve(new Response(JSON.stringify(cuerpo), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    let soltar: () => void = () => {};
    const frenado = new Promise<void>((r) => (soltar = r));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { headers: { Authorization: string } }) => {
        const token = init.headers.Authorization;
        if (token === 'Bearer tok-a') await frenado; // el primer niño tarda
        if (url.endsWith('/alumno/tareas')) return respuestaDe([{ id: `t-${token}`, cuento: 'c', titulo: 'x', limite: null, nota: null, hecha: false }]);
        if (url.endsWith('/alumno/progresos')) return respuestaDe([]);
        return new Response('{}', { status: 503 });
      }),
    );
    localStorage.setItem('alumno.sesion', JSON.stringify({ token: 'tok-a', ingresoId: 'i', estudianteId: 'a', lugar: 'casa' }));
    useAuthStore.setState({ activeStudentId: 'a', alumnoToken: 'tok-a', supervision: false });
    const primero = refrescarDatosDelAlumno(true);

    localStorage.setItem('alumno.sesion', JSON.stringify({ token: 'tok-b', ingresoId: 'i', estudianteId: 'b', lugar: 'casa' }));
    useAuthStore.setState({ activeStudentId: 'b', alumnoToken: 'tok-b' });
    const segundo = refrescarDatosDelAlumno(true);

    expect(segundo).not.toBe(primero);
    await segundo;
    expect(useTareasDelServidor.getState().porAlumno['b']?.[0].id).toBe('t-Bearer tok-b');
    soltar();
    await primero;
    useAuthStore.setState({ activeStudentId: null, alumnoToken: null });
  });
});

describe('refrescarDatosDelAlumno y las monedas extra', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState({ activeStudentId: null, alumnoToken: null });
  });

  const respuestaDe = (cuerpo: unknown) => Promise.resolve(new Response(JSON.stringify(cuerpo), { status: 200, headers: { 'Content-Type': 'application/json' } }));

  it('trae los reconocimientos del niño y, si falla, conserva lo último guardado', async () => {
    let falla = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/alumno/reconocimientos')) return falla ? new Response('{}', { status: 503 }) : respuestaDe([{ id: 'r1', monedas: 3, creado: '2026-12-02T10:00:00Z' }]);
        if (url.endsWith('/alumno/tareas') || url.endsWith('/alumno/progresos')) return respuestaDe([]);
        return new Response('{}', { status: 503 });
      }),
    );
    localStorage.setItem('alumno.sesion', JSON.stringify({ token: 'tok-r', ingresoId: 'i', estudianteId: 'rec-1', lugar: 'casa' }));
    useAuthStore.setState({ activeStudentId: 'rec-1', alumnoToken: 'tok-r', supervision: false });

    await refrescarDatosDelAlumno(true);
    expect(useReconocimientosDelServidor.getState().porAlumno['rec-1']).toEqual([{ id: 'r1', monedas: 3, creado: '2026-12-02T10:00:00Z' }]);

    falla = true;
    await refrescarDatosDelAlumno(true);
    expect(useReconocimientosDelServidor.getState().porAlumno['rec-1']).toHaveLength(1);
  });
});
