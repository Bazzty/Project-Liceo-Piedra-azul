import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { agregarEstudiante, darDeBajaEstudiante, guardarAjustesEstudiante, reactivarEstudiante, sincronizarEstudiantes } from './estudiantes';
import { clienteDeConsultas } from './docenteServidor';
import { guardarAjustesEnServidor, type EstudianteDelServidor } from './servidor';

const servidor = vi.hoisted(() => ({ lista: [] as EstudianteDelServidor[] }));
vi.mock('./servidor', () => ({
  guardarAjustesEnServidor: vi.fn(),
  cambiarEstadoEstudiante: vi.fn(async (id: string, activo: boolean) => ({ id, curso_id: 'c1', nombre: 'Luz', inicial_apellido: null, tema_visual: 'suave', personaje: null, voz: null, nota_docente: null, apoyos: {}, activo, creado: null })),
  listarEstudiantes: vi.fn(async () => servidor.lista),
  crearEstudiante: vi.fn(async (d: { nombre: string; inicial_apellido?: string }) => ({
    id: 'nuevo',
    curso_id: 'c1',
    nombre: d.nombre,
    inicial_apellido: d.inicial_apellido ?? null,
    tema_visual: 'suave',
    personaje: null,
    voz: null,
    nota_docente: null,
    apoyos: {},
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
  voz: null,
  nota_docente: null,
  apoyos: {},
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

  it('en los que ya existen el servidor manda: color, personaje, voz, nota y apoyos', async () => {
    await db.alumnos.add({ id: 'e1', nombre: 'Lu', apellido: '', temaId: 'alto-contraste', vozId: 'catalina-cl', notaDocente: 'vieja', fechaCreacion: '' });
    servidor.lista = [
      {
        ...delServidor('e1', 'Luz', 'R'),
        personaje: 'zorro',
        voz: null,
        nota_docente: 'nueva',
        apoyos: { barrido: { activo: true, motivo: 'Motriz', desde: '2026-03-01' } },
      },
    ];
    await sincronizarEstudiantes();

    const local = await db.alumnos.get('e1');
    expect(local).toMatchObject({ nombre: 'Luz', apellido: 'R', temaId: 'calida', personajeId: 'zorro', notaDocente: 'nueva' });
    expect(local?.vozId).toBeUndefined();
    expect(local?.apoyos).toEqual({ barrido: { activo: true, motivo: 'Motriz', desde: '2026-03-01' } });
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

  it('al agregar, dar de baja o reactivar, vuelve a pedir el resumen del curso (el libro se actualiza sin recargar)', async () => {
    const invalidar = vi.spyOn(clienteDeConsultas, 'invalidateQueries');
    const deResumen = () => invalidar.mock.calls.filter(([f]) => JSON.stringify(f?.queryKey) === JSON.stringify(['docente', 'resumen'])).length;

    await agregarEstudiante({ nombre: 'Ema' });
    expect(deResumen()).toBe(1);
    await darDeBajaEstudiante('nuevo');
    expect(deResumen()).toBe(2);
    await reactivarEstudiante('nuevo', 'c1');
    expect(deResumen()).toBe(3);
    invalidar.mockRestore();
  });

  describe('guardarAjustesEstudiante', () => {
    it('manda el PATCH con los nombres del servidor y deja en Dexie lo que respondió', async () => {
      await db.alumnos.add({ id: 'e1', nombre: 'Luz', apellido: 'R', temaId: 'suave', fechaCreacion: '' });
      vi.mocked(guardarAjustesEnServidor).mockResolvedValue({
        ...delServidor('e1', 'Luz', 'R'),
        tema_visual: 'monocromatica',
        voz: 'catalina-cl',
        nota_docente: 'Hola',
        apoyos: { vozLenta: { activo: true, motivo: null, desde: '2026-03-01' } },
      });

      await guardarAjustesEstudiante('e1', {
        temaId: 'monocromatica',
        vozId: 'catalina-cl',
        notaDocente: 'Hola',
        apoyos: { vozLenta: { activo: true, desde: '2026-03-01' }, barrido: { activo: false } },
      });

      expect(guardarAjustesEnServidor).toHaveBeenCalledWith('e1', {
        tema_visual: 'monocromatica',
        voz: 'catalina-cl',
        nota_docente: 'Hola',
        apoyos: [
          { apoyo: 'vozLenta', activo: true, desde: '2026-03-01' },
          { apoyo: 'barrido', activo: false },
        ],
      });
      expect(await db.alumnos.get('e1')).toMatchObject({ temaId: 'monocromatica', vozId: 'catalina-cl', notaDocente: 'Hola' });
    });

    it('si el servidor falla, lanza el error y no toca Dexie', async () => {
      await db.alumnos.add({ id: 'e1', nombre: 'Luz', apellido: 'R', temaId: 'suave', fechaCreacion: '' });
      vi.mocked(guardarAjustesEnServidor).mockRejectedValue(new Error('Sin conexión'));

      await expect(guardarAjustesEstudiante('e1', { temaId: 'calida' })).rejects.toThrow('Sin conexión');
      expect((await db.alumnos.get('e1'))?.temaId).toBe('suave');
    });
  });
});
