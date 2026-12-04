import { useMemo } from 'react';
import { useAlumnos, useCuentos } from '@/api';
import { mensajeDeError, useTareasDelCurso } from '@/api/docenteServidor';
import { palabrasDificiles, resultadosDeJuegos } from '@/features/docente/components/resultados';
import { yaHayTareaPendiente } from '@/features/docente/components/tareas';
import { useActividadesDelCurso } from '@/features/docente/components/useActividadesDelCurso';
import { useLibroCurso } from '@/features/docente/components/useLibroCurso';
import { UMBRALES } from '@/features/docente/components/umbrales';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { NIVELES_CAMINO } from '@/shared/config/niveles';
import type { Cuento } from '@/types';

export interface PropuestaPlan {
  id: string;
  tipo: 'avanzar' | 'refuerzo_curso' | 'refuerzo_alumno';
  cuento: Cuento;
  /** Todo el curso o los ids de los niños. */
  destino: 'todos' | string[];
  etiqueta: string;
  motivo: string;
}

/** Fracción del curso que debe haber leído un nivel para pasar al siguiente. */
const AVANCE_ESPERADO = 0.7;
/** Un cuento ya leído por más de esta fracción del curso no se propone para avanzar. */
const YA_LEIDO_POR_LA_MAYORIA = 0.5;

const palabrasDe = (c: Cuento) => new Set(c.paginas.flatMap((p) => p.palabras.map((w) => w.texto.toLowerCase())));

/**
 * Plan sugerido para la semana, a partir de cómo va el curso: avanzar en el nivel donde está, reforzar las
 * palabras que más cuestan y apoyar a quienes más lo necesitan. Son sugerencias: la docente acepta o ajusta.
 * `propuestas` es null mientras carga o si falló algo del servidor: en ese caso `error` dice qué, para no hacerlo pasar por «sin plan».
 */
export function usePlanSemanal(): { propuestas: PropuestaPlan[] | null; error: string | null; reintentar: () => void } {
  const alumnos = useAlumnos();
  const cuentos = useCuentos();
  const cursoId = useCursoStore((s) => s.cursoId);
  const { libro, error: errorLibro, reintentar: reintentarLibro } = useLibroCurso();
  const consultaDeTareas = useTareasDelCurso(cursoId);
  const tareas = consultaDeTareas.data;
  const idsDelCurso = useMemo(() => (alumnos ?? []).map((a) => a.id ?? '').filter(Boolean), [alumnos]);
  const { porEstudiante, cargando, error: errorActividad } = useActividadesDelCurso(idsDelCurso);

  const propuestas = useMemo(() => {
    if (!alumnos || !cuentos || !libro || !tareas || cargando) return null;
    const ids = idsDelCurso;
    const publicados = cuentos.filter((c) => c.estado === 'publicado' && c.id && c.origen !== 'local');
    const leidoPor = (cuentoId: string) =>
      [...porEstudiante.values()].filter((a) => a.progresos.some((p) => p.completado && p.cuento === cuentoId)).length;
    const propuestas: PropuestaPlan[] = [];
    const usados = new Set<string>();
    const agregar = (p: Omit<PropuestaPlan, 'id'>) => {
      if (usados.has(p.cuento.id ?? '') || yaHayTareaPendiente(tareas, p.cuento.id ?? '', p.destino)) return;
      usados.add(p.cuento.id ?? '');
      propuestas.push({ ...p, id: `plan-${propuestas.length}-${p.cuento.id}` });
    };

    // 1. Avanzar: el primer nivel que el curso aún no domina
    for (const nivel of NIVELES_CAMINO) {
      const delNivel = publicados.filter((c) => c.nivelId === nivel.id);
      if (delNivel.length === 0 || ids.length === 0) continue;
      const leidos = delNivel.reduce((t, c) => t + leidoPor(c.id ?? ''), 0);
      if (leidos / (delNivel.length * ids.length) >= AVANCE_ESPERADO) continue;
      const siguiente = delNivel.find((c) => leidoPor(c.id ?? '') / ids.length < YA_LEIDO_POR_LA_MAYORIA);
      if (siguiente) {
        agregar({
          tipo: 'avanzar',
          cuento: siguiente,
          destino: 'todos',
          etiqueta: `Avanzar en ${nivel.nombre}`,
          motivo: `Solo ${leidoPor(siguiente.id ?? '')} de ${ids.length} lo han leído.`,
        });
      }
      break;
    }

    // 2. Reforzar lo que más cuesta al curso
    const juegosDelCurso = [...porEstudiante.values()].flatMap((a) => a.juegos);
    const delCurso = palabrasDificiles(resultadosDeJuegos(juegosDelCurso), 6).filter((p) => p.veces >= 2);
    if (delCurso.length > 0) {
      const mejor = publicados
        .map((c) => ({ c, coinciden: delCurso.filter((p) => palabrasDe(c).has(p.palabra.toLowerCase())).map((p) => p.palabra) }))
        .filter((x) => x.coinciden.length >= 1)
        .sort((a, b) => b.coinciden.length - a.coinciden.length)[0];
      if (mejor) {
        agregar({
          tipo: 'refuerzo_curso',
          cuento: mejor.c,
          destino: 'todos',
          etiqueta: 'Reforzar con el curso',
          motivo: `Incluye palabras que cuestan a varios: ${mejor.coinciden.join(', ')}.`,
        });
      }
    }

    // 3. Apoyo individual: quienes tienen palabras que les cuestan y bajo rendimiento o tareas vencidas
    libro.filas
      .filter((f) => f.alumno.id && f.palabrasDificiles.length > 0 && ((f.sinAyuda !== null && f.sinAyuda < UMBRALES.porcentajeSinAyudaBajo) || f.tareasVencidas > 0))
      .slice(0, 3)
      .forEach((f) => {
        const propias = f.palabrasDificiles.map((p) => p.toLowerCase());
        const mejor = publicados
          .map((c) => ({ c, coinciden: propias.filter((p) => palabrasDe(c).has(p)) }))
          .filter((x) => x.coinciden.length >= 1)
          .sort((a, b) => b.coinciden.length - a.coinciden.length)[0];
        if (mejor && f.alumno.id) {
          agregar({
            tipo: 'refuerzo_alumno',
            cuento: mejor.c,
            destino: [f.alumno.id],
            etiqueta: `Refuerzo para ${f.alumno.nombre}`,
            motivo: `Le cuestan: ${mejor.coinciden.join(', ')}.`,
          });
        }
      });

    return propuestas;
  }, [alumnos, cuentos, libro, tareas, cargando, idsDelCurso, porEstudiante]);

  const error =
    errorLibro ??
    (consultaDeTareas.error ? mensajeDeError(consultaDeTareas.error, 'No se pudieron cargar las tareas del curso.') : null) ??
    (errorActividad ? mensajeDeError(errorActividad, 'No se pudo cargar la actividad del curso.') : null);
  const reintentar = () => {
    reintentarLibro();
    if (consultaDeTareas.error) void consultaDeTareas.refetch();
  };
  return { propuestas, error, reintentar };
}
