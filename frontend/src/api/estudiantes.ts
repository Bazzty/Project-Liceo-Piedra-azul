import { db } from '@/db/db';
import type { Alumno, ApoyoId, VozId } from '@/types';
import {
  cambiarEstadoEstudiante,
  crearEstudiante,
  guardarAjustesEnServidor,
  listarEstudiantes,
  type AjustesParaServidor,
  type EstudianteDelServidor,
} from './servidor';
import { clienteDeConsultas } from './docenteServidor';

/** El libro del curso sale del resumen del servidor: tras sumar o quitar a un niño se vuelve a pedir. */
const refrescarResumenes = () => clienteDeConsultas.invalidateQueries({ queryKey: ['docente', 'resumen'] });

/**
 * Los estudiantes viven en el servidor (así los ven todos los equipos). El resto de la app los lee de IndexedDB,
 * así que aquí se copia la lista del servidor al navegador.
 *
 * El servidor es la fuente de nombre, inicial, color, personaje, voz, apoyos y nota: al copiar se pisan los locales
 * (así un cambio de la docente en otro equipo llega a este).
 */
const apoyosLocales = (e: EstudianteDelServidor): Alumno['apoyos'] => {
  const apoyos: NonNullable<Alumno['apoyos']> = {};
  for (const [id, a] of Object.entries(Array.isArray(e.apoyos) ? {} : e.apoyos ?? {})) {
    if (!a?.activo) continue;
    apoyos[id as ApoyoId] = { activo: true, ...(a.motivo ? { motivo: a.motivo } : {}), ...(a.desde ? { desde: a.desde } : {}) };
  }
  return apoyos;
};

/** Lo que el servidor manda de los ajustes, en la forma local. */
const ajustesLocales = (e: EstudianteDelServidor): Partial<Alumno> => ({
  temaId: e.tema_visual,
  personajeId: e.personaje ?? 'oso',
  vozId: (e.voz ?? undefined) as VozId | undefined,
  notaDocente: e.nota_docente ?? '',
  apoyos: apoyosLocales(e),
  calma: e.calma ?? null,
  agenda: e.agenda ?? null,
} as Partial<Alumno>);

const nuevoAlumnoLocal = (e: EstudianteDelServidor): Alumno => ({
  id: e.id,
  nombre: e.nombre,
  apellido: e.inicial_apellido ?? '',
  temaId: e.tema_visual,
  fechaCreacion: e.creado ?? new Date().toISOString(),
  ...ajustesLocales(e),
  ...(e.unidades_abiertas ? { unidadesAbiertas: e.unidades_abiertas } : {}),
});

async function copiarAlNavegador(estudiantes: EstudianteDelServidor[], quitarLosQueNoEstan: boolean) {
  await db.transaction('rw', db.alumnos, async () => {
    for (const e of estudiantes) {
      const local = await db.alumnos.get(e.id);
      if (local) {
        await db.alumnos.update(e.id, {
          nombre: e.nombre,
          apellido: e.inicial_apellido ?? '',
          ...ajustesLocales(e),
          ...(e.creado ? { fechaCreacion: e.creado } : {}),
          ...(e.unidades_abiertas ? { unidadesAbiertas: e.unidades_abiertas } : {}),
        });
      } else await db.alumnos.add(nuevoAlumnoLocal(e));
    }
    if (quitarLosQueNoEstan) {
      const enServidor = new Set(estudiantes.map((e) => e.id));
      const sobran = (await db.alumnos.toArray()).map((a) => a.id).filter((id): id is string => !!id && !enServidor.has(id));
      if (sobran.length > 0) await db.alumnos.bulkDelete(sobran);
    }
  });
}

/**
 * Trae la lista del servidor y la deja igual en este navegador (los dados de baja desaparecen de las listas;
 * su progreso local queda guardado).
 */
export async function sincronizarEstudiantes(cursoId: string | null = null): Promise<void> {
  // En el navegador queda solo el curso que se está mirando: así todas las pantallas muestran ese curso.
  const estudiantes = await listarEstudiantes(cursoId ? { cursoId } : {});
  await copiarAlNavegador(estudiantes, true);
}

/** Agrega el estudiante en el servidor y lo deja disponible de inmediato en este navegador. */
export async function agregarEstudiante(datos: { nombre: string; inicialApellido?: string; cursoId?: string }): Promise<Alumno> {
  const creado = await crearEstudiante({
    nombre: datos.nombre,
    ...(datos.cursoId ? { curso_id: datos.cursoId } : {}),
    ...(datos.inicialApellido ? { inicial_apellido: datos.inicialApellido } : {}),
  });
  await copiarAlNavegador([creado], false);
  void refrescarResumenes();
  return nuevoAlumnoLocal(creado);
}

const aServidor = (cambios: Partial<Alumno>): AjustesParaServidor => {
  const c: AjustesParaServidor = {};
  if (cambios.temaId !== undefined) c.tema_visual = cambios.temaId as AjustesParaServidor['tema_visual'];
  if (cambios.personajeId !== undefined) c.personaje = cambios.personajeId;
  if (cambios.vozId !== undefined) c.voz = cambios.vozId;
  if (cambios.notaDocente !== undefined) c.nota_docente = cambios.notaDocente.trim() === '' ? null : cambios.notaDocente;
  if (cambios.apoyos !== undefined) {
    c.apoyos = (Object.entries(cambios.apoyos) as [ApoyoId, NonNullable<Alumno['apoyos']>[ApoyoId]][]).flatMap(([apoyo, a]) =>
      a ? [{ apoyo, activo: !!a.activo, ...(a.motivo ? { motivo: a.motivo } : {}), ...(a.desde ? { desde: a.desde } : {}) }] : [],
    );
  }
  const calma = (cambios as { calma?: AjustesParaServidor['calma'] }).calma;
  if (calma !== undefined) c.calma = calma;
  if (cambios.agenda !== undefined) c.agenda = cambios.agenda;
  return c;
};

/**
 * Guarda en el servidor los ajustes propios del niño (color, personaje, voz, nota, apoyos) y luego deja en este
 * navegador lo que el servidor confirmó. Si el servidor falla, lanza el error y no toca nada local.
 */
export async function guardarAjustesEstudiante(id: string, cambios: Partial<Alumno>): Promise<void> {
  const guardado = await guardarAjustesEnServidor(id, aServidor(cambios));
  await copiarAlNavegador([guardado], false);
}

/** Da de baja: deja de verse en el curso (en el servidor y en este navegador). Su historial queda guardado. */
export async function darDeBajaEstudiante(id: string): Promise<void> {
  await cambiarEstadoEstudiante(id, false);
  await db.alumnos.delete(id);
  void refrescarResumenes();
}

/** Vuelve a dejar activo a un estudiante dado de baja; si es del curso que se mira, aparece de inmediato. */
export async function reactivarEstudiante(id: string, cursoActual: string | null): Promise<void> {
  const estudiante = await cambiarEstadoEstudiante(id, true);
  if (!cursoActual || estudiante.curso_id === cursoActual) await copiarAlNavegador([estudiante], false);
  void refrescarResumenes();
}

let ultimaSincronizacion = 0;
let ultimoCurso: string | null | undefined;
let enCurso: Promise<void> | null = null;

/**
 * Para las pantallas del panel: sincroniza al abrirlas, pero no más de una vez cada 30 s (cada pantalla monta
 * su propio marco). Sin conexión no hace nada: se sigue con la lista que ya hay en el navegador.
 */
export function sincronizarEstudiantesSiHaceFalta(cursoId: string | null, ahora = Date.now()): Promise<void> {
  const mismoCurso = cursoId === ultimoCurso;
  if (enCurso && mismoCurso) return enCurso;
  if (mismoCurso && ahora - ultimaSincronizacion < 30_000) return Promise.resolve();
  ultimoCurso = cursoId;
  enCurso = listarEstudiantes(cursoId ? { cursoId } : {})
    .then(async (estudiantes) => {
      // Si mientras tanto se eligió otro curso, esta respuesta ya no sirve.
      if (ultimoCurso !== cursoId) return;
      await copiarAlNavegador(estudiantes, true);
      ultimaSincronizacion = Date.now();
    })
    .catch((error: unknown) => {
      console.warn('No se pudo traer la lista de estudiantes del servidor:', error);
    })
    .finally(() => {
      enCurso = null;
    });
  return enCurso;
}
