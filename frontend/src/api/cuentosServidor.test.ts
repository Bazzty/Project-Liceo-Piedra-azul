import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import type { Cuento, Nivel } from '@/types';
import { aCuentoLocal, copiarCuentos, descartarCopiaLocal, esCuentoLocal, esCuentoPorSubir, sincronizarCuentosPublicados, subirCuentoLocal, tipoDe } from './cuentosServidor';
import type { CuentoDelServidor } from './servidor';

const publicados = vi.hoisted(() => ({ falla: false, lista: [] as unknown[] }));
const servidor = vi.hoisted(() => ({ crearCuentoEnServidor: vi.fn(), enviarCuentoARevision: vi.fn() }));
vi.mock('./servidor', () => ({
  listarCuentosPublicados: vi.fn(async () => {
    if (publicados.falla) throw new Error('sin conexión');
    return publicados.lista;
  }),
  crearCuentoEnServidor: servidor.crearCuentoEnServidor,
  enviarCuentoARevision: servidor.enviarCuentoARevision,
}));

const niveles: Nivel[] = [
  { id: 'nivel-a', codigo: 'A', nombre: 'Sílabas', descripcion: '', orden: 1 },
  { id: 'nivel-b', codigo: 'D', nombre: 'Cuentos', descripcion: '', orden: 4 },
];

const delServidor = (id: string, extra: Partial<CuentoDelServidor> = {}): CuentoDelServidor => ({
  id,
  nivel_codigo: 'D',
  tipo: 'cuento',
  titulo: `Cuento ${id}`,
  descripcion: null,
  orden: null,
  estado: 'publicado',
  contenido: { paginas: [{ numeroPagina: 1, textoCompleto: 'Hola', palabras: [{ texto: 'Hola' }] }], portadaUrl: '/portada.png' },
  autor: { id: 'u-1', nombre: 'Ana' },
  comentario_revision: null,
  creado: '2026-11-20T10:00:00+00:00',
  actualizado: '2026-11-21T10:00:00+00:00',
  ...extra,
});

const local = (id: string, extra: Partial<Cuento> = {}): Cuento => ({
  id,
  nivelId: 'nivel-b',
  titulo: id,
  descripcion: '',
  paginas: [],
  estado: 'publicado',
  fechaCreacion: '2026-11-01T00:00:00.000Z',
  ...extra,
});

describe('cuentos del servidor en el navegador', () => {
  beforeEach(async () => {
    await db.cuentos.clear();
    await db.niveles.clear();
    await db.niveles.bulkPut(niveles);
    publicados.falla = false;
    publicados.lista = [];
  });

  it('un publicado con clave_app queda con ese id y reemplaza al sembrado sin duplicarlo', async () => {
    await db.cuentos.put(local('cuento-x', { titulo: 'Sembrado' }));
    publicados.lista = [delServidor('01ULIDSERVIDOR', { clave_app: 'cuento-x', titulo: 'Del servidor' })];

    await sincronizarCuentosPublicados();

    const todos = await db.cuentos.toArray();
    expect(todos).toHaveLength(1);
    expect(todos[0]).toMatchObject({ id: 'cuento-x', titulo: 'Del servidor', origen: 'servidor' });
    expect(await db.cuentos.get('01ULIDSERVIDOR')).toBeUndefined();

    // Una segunda sincronización tampoco lo borra ni lo duplica.
    await sincronizarCuentosPublicados();
    expect(await db.cuentos.count()).toBe(1);
  });

  it('el mapeo deja origen «servidor» y el nivel local que corresponde al código', () => {
    const c = aCuentoLocal(delServidor('s1', { nivel_codigo: 'A', comentario_revision: 'Falta audio', orden: 3 }), niveles);

    expect(c).toMatchObject({
      id: 's1',
      nivelId: 'nivel-a',
      titulo: 'Cuento s1',
      descripcion: '',
      portadaUrl: '/portada.png',
      estado: 'publicado',
      orden: 3,
      comentarioRevision: 'Falta audio',
      fechaCreacion: '2026-11-20T10:00:00+00:00',
      fechaCambio: '2026-11-21T10:00:00+00:00',
      origen: 'servidor',
      autor: { id: 'u-1', nombre: 'Ana' },
    });
    expect(c?.paginas).toHaveLength(1);
  });

  it('omite un cuento de un nivel desconocido (con aviso) y los archivados', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(aCuentoLocal(delServidor('x', { nivel_codigo: 'Z' }), niveles)).toBeNull();
    expect(aviso).toHaveBeenCalled();
    expect(aCuentoLocal(delServidor('y', { estado: 'archivado' }), niveles)).toBeNull();

    await copiarCuentos([delServidor('x', { nivel_codigo: 'Z' }), delServidor('ok')], false);

    expect(await db.cuentos.get('x')).toBeUndefined();
    expect(await db.cuentos.get('ok')).toMatchObject({ origen: 'servidor', nivelId: 'nivel-b' });
    aviso.mockRestore();
  });

  it("con 'todos' no borra cuentos sin origen ni 'app' ni 'local', y sí borra un 'servidor' que ya no vino", async () => {
    await db.cuentos.bulkPut([
      local('base'),
      local('de-la-app', { origen: 'app' }),
      local('actividad', { origen: 'local' }),
      local('viejo', { origen: 'servidor', estado: 'borrador' }),
      local('sigue', { origen: 'servidor' }),
    ]);

    await copiarCuentos([delServidor('sigue'), delServidor('nuevo')], 'todos');

    const ids = (await db.cuentos.toArray()).map((c) => c.id).sort();
    expect(ids).toEqual(['actividad', 'base', 'de-la-app', 'nuevo', 'sigue']);
  });

  it("con 'publicados' no borra borradores ni cuentos en revisión del servidor, pero sí un publicado que ya no vino", async () => {
    await db.cuentos.bulkPut([
      local('borrador', { origen: 'servidor', estado: 'borrador' }),
      local('revision', { origen: 'servidor', estado: 'en_revision' }),
      local('despublicado', { origen: 'servidor', estado: 'publicado' }),
      local('base'),
      local('actividad', { origen: 'local' }),
    ]);

    await copiarCuentos([delServidor('nuevo')], 'publicados');

    const ids = (await db.cuentos.toArray()).map((c) => c.id).sort();
    expect(ids).toEqual(['actividad', 'base', 'borrador', 'nuevo', 'revision']);
  });

  it('sin conexión la app del niño sigue con lo guardado', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await db.cuentos.put(local('copia', { origen: 'servidor' }));
    publicados.falla = true;

    await expect(sincronizarCuentosPublicados()).resolves.toBeUndefined();

    expect(await db.cuentos.get('copia')).toBeDefined();
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
  });
});

describe('esCuentoLocal', () => {
  it('los sembrados (publicados y sin origen) son de la app; los viejos sin publicar y las actividades, locales', () => {
    expect(esCuentoLocal({ estado: 'publicado' })).toBe(false);
    expect(esCuentoLocal({ estado: 'en_revision' })).toBe(true);
    expect(esCuentoLocal({ estado: 'publicado', origen: 'local' })).toBe(true);
    expect(esCuentoLocal({ estado: 'borrador', origen: 'servidor' })).toBe(false);
  });

  it('se pueden subir los cuentos viejos del navegador (sin origen, sin publicar) y las actividades propias (origen local)', () => {
    expect(esCuentoPorSubir({ estado: 'borrador' })).toBe(true);
    expect(esCuentoPorSubir({ estado: 'en_revision' })).toBe(true);
    expect(esCuentoPorSubir({ estado: 'publicado' })).toBe(false);
    expect(esCuentoPorSubir({ estado: 'borrador', origen: 'local' })).toBe(true);
    expect(esCuentoPorSubir({ estado: 'publicado', origen: 'local' })).toBe(true);
    expect(esCuentoPorSubir({ estado: 'borrador', origen: 'servidor' })).toBe(false);
  });

  it('una actividad propia de antes es una actividad aunque no traiga el tipo', () => {
    expect(tipoDe({ origen: 'local' })).toBe('actividad');
    expect(tipoDe({ origen: 'servidor', tipo: 'actividad' })).toBe('actividad');
    expect(tipoDe({})).toBe('cuento');
  });

  it('subir una actividad propia «publicada» solo aquí la deja como borrador de tipo actividad y no la envía', async () => {
    const propia = local('actividad-propia-1', { estado: 'publicado', origen: 'local', titulo: 'Granja' });
    await db.cuentos.put(propia);
    servidor.crearCuentoEnServidor.mockResolvedValue(delServidor('01ACT', { estado: 'borrador', tipo: 'actividad', titulo: 'Granja' }));
    servidor.enviarCuentoARevision.mockClear();

    const { cuento } = await subirCuentoLocal(propia);

    expect(servidor.crearCuentoEnServidor).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'actividad', titulo: 'Granja' }));
    expect(servidor.enviarCuentoARevision).not.toHaveBeenCalled();
    expect(cuento).toMatchObject({ id: '01ACT', origen: 'servidor', estado: 'borrador', tipo: 'actividad' });
    expect(await db.cuentos.get('actividad-propia-1')).toBeUndefined();
  });

  it('descartarCopiaLocal borra la copia del navegador pero nunca una del servidor', async () => {
    await db.cuentos.put(local('viejo', { estado: 'borrador' }));
    await db.cuentos.put(local('01SRV', { estado: 'borrador', origen: 'servidor' }));

    await descartarCopiaLocal('viejo');
    await descartarCopiaLocal('01SRV');
    await descartarCopiaLocal('no-existe');

    expect(await db.cuentos.get('viejo')).toBeUndefined();
    expect(await db.cuentos.get('01SRV')).toBeDefined();
  });

  it('copiar cuentos del servidor conserva el tipo y los temas', async () => {
    await copiarCuentos([delServidor('01T', { tipo: 'actividad', temas: [{ id: 'tm1', nombre: 'Animales' }] })], false);

    expect(await db.cuentos.get('01T')).toMatchObject({ tipo: 'actividad', temas: [{ id: 'tm1', nombre: 'Animales' }] });
  });

  it('subir un cuento en revisión lo crea en el servidor, lo reenvía y borra la copia vieja', async () => {
    const viejo = local('viejo', { estado: 'en_revision', titulo: 'Mi Mochila', paginas: [{ numeroPagina: 1, textoCompleto: 'Hola', palabras: [] }] });
    await db.cuentos.put(viejo);
    servidor.crearCuentoEnServidor.mockResolvedValue(delServidor('01NUEVO', { estado: 'borrador', titulo: 'Mi Mochila' }));
    servidor.enviarCuentoARevision.mockResolvedValue(delServidor('01NUEVO', { estado: 'en_revision', titulo: 'Mi Mochila' }));

    const { cuento, aviso } = await subirCuentoLocal(viejo);

    expect(servidor.crearCuentoEnServidor).toHaveBeenCalledWith(expect.objectContaining({ nivel_codigo: 'D', titulo: 'Mi Mochila' }));
    expect(servidor.enviarCuentoARevision).toHaveBeenCalledWith('01NUEVO');
    expect(aviso).toBeUndefined();
    expect(cuento).toMatchObject({ id: '01NUEVO', origen: 'servidor', estado: 'en_revision' });
    expect(await db.cuentos.get('viejo')).toBeUndefined();
  });

  it('al subir pasa el progreso, los registros y lo pendiente al id nuevo del servidor', async () => {
    const propia = local('actividad-propia-9', { origen: 'local', tipo: 'actividad', titulo: 'Granja' });
    await db.cuentos.put(propia);
    await db.progresos.clear();
    await db.registros.clear();
    await db.pendientes.clear();
    await db.progresos.bulkAdd([
      { alumnoId: 'a1', cuentoId: 'actividad-propia-9', completado: true, fechaUltimoAcceso: '2026-12-01T00:00:00Z' },
      { alumnoId: 'a1', cuentoId: 'otro', completado: false, fechaUltimoAcceso: '2026-12-01T00:00:00Z' },
    ]);
    await db.registros.bulkAdd([
      { id: 'r1', alumnoId: 'a1', tipo: 'actividad', cuentoId: 'actividad-propia-9', detalle: 'x', lugar: 'casa', fecha: '2026-12-01T00:00:00Z' },
      { id: 'r2', alumnoId: 'a1', tipo: 'actividad', cuentoId: 'otro', detalle: 'x', lugar: 'casa', fecha: '2026-12-01T00:00:00Z' },
    ]);
    await db.pendientes.bulkAdd([
      { tipo: 'juego', payload: { id: 'J1', cuento: 'actividad-propia-9', aciertos: 1, total: 2 }, token: 't', creado: '2026-12-01T00:00:00Z' },
      { tipo: 'progreso', payload: { cuento: 'otro' }, token: 't', creado: '2026-12-01T00:00:00Z' },
    ]);
    servidor.crearCuentoEnServidor.mockResolvedValue(delServidor('01SUBIDA', { estado: 'borrador', tipo: 'actividad' }));

    await subirCuentoLocal(propia);

    expect((await db.progresos.toArray()).map((p) => p.cuentoId).sort()).toEqual(['01SUBIDA', 'otro']);
    expect((await db.registros.toArray()).map((r) => r.cuentoId).sort()).toEqual(['01SUBIDA', 'otro']);
    expect((await db.pendientes.orderBy('id').toArray()).map((p) => p.payload.cuento)).toEqual(['01SUBIDA', 'otro']);
    expect(await db.cuentos.get('actividad-propia-9')).toBeUndefined();
  });

  it('si el reenvío falla, queda como borrador en el servidor y se avisa', async () => {
    const viejo = local('viejo', { estado: 'en_revision', titulo: 'Mi Mochila' });
    await db.cuentos.put(viejo);
    servidor.crearCuentoEnServidor.mockResolvedValue(delServidor('01NUEVO', { estado: 'borrador' }));
    servidor.enviarCuentoARevision.mockRejectedValue(new Error('sin conexión'));

    const { cuento, aviso } = await subirCuentoLocal(viejo);

    expect(cuento.estado).toBe('borrador');
    expect(aviso).toMatch(/se subió como borrador/);
    expect(await db.cuentos.get('viejo')).toBeUndefined();
  });

  it('si crear falla, la copia vieja se conserva', async () => {
    const viejo = local('viejo', { estado: 'borrador' });
    await db.cuentos.put(viejo);
    servidor.crearCuentoEnServidor.mockRejectedValue(new Error('sin conexión'));

    await expect(subirCuentoLocal(viejo)).rejects.toThrow('sin conexión');
    expect(await db.cuentos.get('viejo')).toBeDefined();
  });
});
