import { db } from '@/db/db';
import { DATOS_DEMO } from '@/shared/config/demo';
import type { Alumno } from '@/types';
import { cambiarEstadoEstudiante, crearEstudiante, listarEstudiantes, type EstudianteDelServidor } from './servidor';

/**
 * Los estudiantes viven en el servidor (así los ven todos los equipos). El resto de la app los lee de IndexedDB,
 * así que aquí se copia la lista del servidor al navegador.
 *
 * Mientras el progreso y los ajustes del niño sigan en el navegador (etapa B), al copiar un estudiante que ya
 * existe solo se actualizan nombre e inicial: su color, personaje, voz, apoyos y nota local no se pisan.
 */
const nuevoAlumnoLocal = (e: EstudianteDelServidor): Alumno => ({
  id: e.id,
  nombre: e.nombre,
  apellido: e.inicial_apellido ?? '',
  temaId: e.tema_visual,
  personajeId: e.personaje ?? 'oso',
  fechaCreacion: e.creado ?? new Date().toISOString(),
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
 * su progreso local queda guardado). Con datos de demostración no se quita nada, para no borrar a los ficticios.
 */
export async function sincronizarEstudiantes(cursoId: string | null = null): Promise<void> {
  // En el navegador queda solo el curso que se está mirando: así todas las pantallas muestran ese curso.
  const estudiantes = await listarEstudiantes(cursoId ? { cursoId } : {});
  await copiarAlNavegador(estudiantes, !DATOS_DEMO);
}

/** Agrega el estudiante en el servidor y lo deja disponible de inmediato en este navegador. */
export async function agregarEstudiante(datos: { nombre: string; inicialApellido?: string; cursoId?: string }): Promise<Alumno> {
  const creado = await crearEstudiante({
    nombre: datos.nombre,
    ...(datos.cursoId ? { curso_id: datos.cursoId } : {}),
    ...(datos.inicialApellido ? { inicial_apellido: datos.inicialApellido } : {}),
  });
  await copiarAlNavegador([creado], false);
  return nuevoAlumnoLocal(creado);
}

/** Da de baja: deja de verse en el curso (en el servidor y en este navegador). Su historial queda guardado. */
export async function darDeBajaEstudiante(id: string): Promise<void> {
  await cambiarEstadoEstudiante(id, false);
  await db.alumnos.delete(id);
}

/** Vuelve a dejar activo a un estudiante dado de baja; si es del curso que se mira, aparece de inmediato. */
export async function reactivarEstudiante(id: string, cursoActual: string | null): Promise<void> {
  const estudiante = await cambiarEstadoEstudiante(id, true);
  if (!cursoActual || estudiante.curso_id === cursoActual) await copiarAlNavegador([estudiante], false);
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
      await copiarAlNavegador(estudiantes, !DATOS_DEMO);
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
