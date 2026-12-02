import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSesionAlumno } from '@/api/alumno';
import { registrarProgreso } from '@/api/progresos';
import { crearRegistro, registroParaServidor } from '@/api/registros';
import { db } from '@/db/db';
import type { Registro } from '@/types';

const fetchFalso = vi.fn();
const base = { alumnoId: 'est-1', lugar: 'casa' as const, fecha: '2026-12-02T10:00:00.000Z', detalle: 'x' };
const ID = '01JZZZZZZZZZZZZZZZZZZZZZZZ';

beforeEach(async () => {
  localStorage.clear();
  await Promise.all([db.registros.clear(), db.pendientes.clear(), db.progresos.clear(), db.cuentos.clear()]);
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(() => Promise.resolve(new Response('{}', { status: 503 }))); // el envío falla: se mira la cola
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => vi.unstubAllGlobals());

describe('registroParaServidor', () => {
  it('actividad → juego (aciertos, total, descanso, difíciles)', async () => {
    const r: Registro = { ...base, tipo: 'actividad', cuentoId: 'c1', aciertos: 3, total: 4, descanso: true, dificiles: ['sapo'] };
    expect(await registroParaServidor(r, ID)).toEqual({
      tipo: 'juego',
      payload: { id: ID, cuento: 'c1', aciertos: 3, total: 4, descanso: true, dificiles: ['sapo'], ocurrido_at: base.fecha },
    });
  });

  it('calma → segundos, ánimo y actividades', async () => {
    const r: Registro = { ...base, tipo: 'calma', calma: { actividades: ['respirar', 'respirar', 'burbujas'], animo: 'mejor', segundos: 61 } };
    expect(await registroParaServidor(r, ID)).toEqual({
      tipo: 'calma',
      payload: { id: ID, animo: 'mejor', segundos: 61, actividades: ['respirar', 'burbujas'], ocurrido_at: base.fecha },
    });
  });

  it('calma → también emoción, origen y las variantes de respiración', async () => {
    const r: Registro = {
      ...base,
      tipo: 'calma',
      calma: { actividades: ['respirar-flor', 'sonidos', 'respirar-cuadrada', 'dibujar'], animo: 'igual', emocion: 'asustado', origen: 'descanso', segundos: 30 },
    };
    expect(await registroParaServidor(r, ID)).toEqual({
      tipo: 'calma',
      payload: { id: ID, animo: 'igual', emocion: 'asustado', origen: 'descanso', segundos: 30, actividades: ['respirar-flor', 'sonidos', 'respirar-cuadrada', 'dibujar'], ocurrido_at: base.fecha },
    });
  });

  it('calma → el origen se recorta a 40 caracteres y sin emoción ni origen no viajan', async () => {
    const largo = await registroParaServidor({ ...base, tipo: 'calma', calma: { actividades: [], segundos: 1, origen: 'o'.repeat(50) } }, ID);
    expect((largo?.payload as { origen: string }).origen).toHaveLength(40);
    const sin = await registroParaServidor({ ...base, tipo: 'calma', calma: { actividades: [], segundos: 1 } }, ID);
    expect(sin?.payload).not.toHaveProperty('emocion');
    expect(sin?.payload).not.toHaveProperty('origen');
  });

  it('tablero → pictogramas (la frase escrita con teclado no viaja)', async () => {
    const r: Registro = { ...base, tipo: 'tablero', pictogramaIds: ['pic-agua', 'pic-mas'] };
    expect(await registroParaServidor(r, ID)).toEqual({ tipo: 'tablero', payload: { id: ID, pictogramas: ['pic-agua', 'pic-mas'], ocurrido_at: base.fecha } });
  });

  it('lectura con cuento → hasta la última página; sin cuentoId no se manda', async () => {
    await db.cuentos.add({ id: 'c1', nivelId: 'n', titulo: 'T', descripcion: '', paginas: [{ numeroPagina: 1, textoCompleto: '', palabras: [] }, { numeroPagina: 2, textoCompleto: '', palabras: [] }], estado: 'publicado', fechaCreacion: '' });
    expect(await registroParaServidor({ ...base, tipo: 'lectura', cuentoId: 'c1', palabrasEscuchadas: 7 }, ID)).toEqual({
      tipo: 'lectura',
      payload: { id: ID, cuento: 'c1', pagina_hasta: 2, palabras_escuchadas: 7, ocurrido_at: base.fecha },
    });
    expect(await registroParaServidor({ ...base, tipo: 'lectura', cuentoId: 'c1', paginaHasta: 1 }, ID)).toEqual({
      tipo: 'lectura',
      payload: { id: ID, cuento: 'c1', pagina_hasta: 1, palabras_escuchadas: 0, ocurrido_at: base.fecha },
    });
    expect(await registroParaServidor({ ...base, tipo: 'lectura' }, ID)).toBeNull();
  });

  it.each(['sesion', 'mi_cuento'] as const)('«%s» no se envía', async (tipo) => {
    expect(await registroParaServidor({ ...base, tipo }, ID)).toBeNull();
  });

  it('los que no traen lo que exige el servidor no se encolan', async () => {
    expect(await registroParaServidor({ ...base, tipo: 'actividad', cuentoId: 'c1', aciertos: 1, total: 0 }, ID)).toBeNull();
    expect(await registroParaServidor({ ...base, tipo: 'actividad', aciertos: 1, total: 2 }, ID)).toBeNull();
    expect(await registroParaServidor({ ...base, tipo: 'tablero', pictogramaIds: [] }, ID)).toBeNull();
    expect(await registroParaServidor({ ...base, tipo: 'calma' }, ID)).toBeNull();
  });
});

describe('crearRegistro y registrarProgreso', () => {
  it('guardan en local y, con el niño con token, encolan con el mismo ULID', async () => {
    guardarSesionAlumno({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'casa' });
    await crearRegistro({ ...base, tipo: 'tablero', pictogramaIds: ['pic-agua'] });
    await registrarProgreso({ alumnoId: 'est-1', cuentoId: 'c1', completado: true, paginaActual: 2, fechaUltimoAcceso: base.fecha });
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalled());

    const [registro] = await db.registros.toArray();
    expect(registro.id).toMatch(/^[0-9A-Z]{26}$/);
    const pendientes = await db.pendientes.orderBy('id').toArray();
    expect(pendientes.map((p) => p.tipo)).toEqual(['tablero', 'progreso']);
    expect(pendientes[0].payload).toMatchObject({ id: registro.id, ingreso_id: 'ing', pictogramas: ['pic-agua'] });
    expect(pendientes[1].payload).toEqual({ cuento: 'c1', completado: true, pagina_actual: 2, ultimo_acceso_at: base.fecha });
    expect(pendientes[0].token).toBe('tok');
  });

  it('sin niño con token solo guardan en local', async () => {
    await crearRegistro({ ...base, tipo: 'tablero', pictogramaIds: ['pic-agua'] });
    await registrarProgreso({ alumnoId: 'est-1', cuentoId: 'c1', completado: true, fechaUltimoAcceso: base.fecha });
    expect(await db.registros.count()).toBe(1);
    expect(await db.progresos.count()).toBe(1);
    expect(await db.pendientes.count()).toBe(0);
  });

  it('un registro que no se manda (sesión) solo queda en local', async () => {
    guardarSesionAlumno({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'casa' });
    await crearRegistro({ ...base, tipo: 'mi_cuento' });
    expect(await db.registros.count()).toBe(1);
    expect(await db.pendientes.count()).toBe(0);
  });
});
