import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { agregarEstudiante, sincronizarEstudiantes } from './estudiantes';
import type { EstudianteDelServidor } from './servidor';

const servidor = vi.hoisted(() => ({ lista: [] as EstudianteDelServidor[] }));
vi.mock('./servidor', () => ({
  listarEstudiantes: vi.fn(async () => servidor.lista),
  crearEstudiante: vi.fn(async (d: { nombre: string; inicial_apellido?: string }) => ({
    id: 'nuevo',
    curso_id: 'c1',
    nombre: d.nombre,
    inicial_apellido: d.inicial_apellido ?? null,
    tema_visual: 'suave',
    personaje: null,
    activo: true,
    creado: '2026-11-29T12:00:00+00:00',
  })),
}));

const delServidor = (id: string, nombre: string, inicial: string | null = null): EstudianteDelServidor => ({
  id,
  curso_id: 'c1',
  nombre,
  inicial_apellido: inicial,
  tema_visual: 'calida',
  personaje: null,
  activo: true,
  creado: '2026-11-20T12:00:00+00:00',
});

describe('estudiantes del servidor en el navegador', () => {
  beforeEach(async () => {
    await db.alumnos.clear();
    servidor.lista = [];
  });

  it('copia las unidades abiertas del curso al crear y al actualizar, sin tocar el esquema', async () => {
    servidor.lista = [{ ...delServidor('e1', 'Luz'), unidades_abiertas: ['u1'] }];
    await sincronizarEstudiantes();
    expect((await db.alumnos.get('e1'))?.unidadesAbiertas).toEqual(['u1']);

    servidor.lista = [{ ...delServidor('e1', 'Luz'), unidades_abiertas: ['u1', 'u2'] }];
    await sincronizarEstudiantes();
    expect((await db.alumnos.get('e1'))?.unidadesAbiertas).toEqual(['u1', 'u2']);

    // Si la respuesta no trae el valor, no se pisa el que ya había.
    servidor.lista = [delServidor('e1', 'Luz')];
    await sincronizarEstudiantes();
    expect((await db.alumnos.get('e1'))?.unidadesAbiertas).toEqual(['u1', 'u2']);
  });

  it('agrega los nuevos con los datos del servidor', async () => {
    servidor.lista = [delServidor('e1', 'Luz', 'R')];
    await sincronizarEstudiantes();

    expect(await db.alumnos.get('e1')).toMatchObject({
      nombre: 'Luz',
      apellido: 'R',
      temaId: 'calida',
      personajeId: 'oso',
      fechaCreacion: '2026-11-20T12:00:00+00:00',
    });
  });

  it('en los que ya existen solo cambia nombre e inicial: no pisa color, voz ni apoyos locales', async () => {
    await db.alumnos.add({ id: 'e1', nombre: 'Lu', apellido: '', temaId: 'alto-contraste', vozId: 'catalina-cl', fechaCreacion: '' });
    servidor.lista = [delServidor('e1', 'Luz', 'R')];
    await sincronizarEstudiantes();

    expect(await db.alumnos.get('e1')).toMatchObject({ nombre: 'Luz', apellido: 'R', temaId: 'alto-contraste', vozId: 'catalina-cl' });
  });

  it('quita de la lista a quien ya no está en el servidor', async () => {
    await db.alumnos.add({ id: 'dado-de-baja', nombre: 'Tomás', apellido: '', temaId: 'suave', fechaCreacion: '' });
    servidor.lista = [delServidor('e1', 'Luz')];
    await sincronizarEstudiantes();

    expect((await db.alumnos.toArray()).map((a) => a.id)).toEqual(['e1']);
  });

  it('al agregar, lo deja de inmediato en el navegador', async () => {
    const alumno = await agregarEstudiante({ nombre: 'Ema', inicialApellido: 'P' });

    expect(alumno).toMatchObject({ id: 'nuevo', nombre: 'Ema', apellido: 'P' });
    expect(await db.alumnos.get('nuevo')).toMatchObject({ nombre: 'Ema', apellido: 'P' });
  });
});
