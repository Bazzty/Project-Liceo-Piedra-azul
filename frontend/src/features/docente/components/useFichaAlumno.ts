import { useMemo } from 'react';
import { useAlumno, useCuentos } from '@/api';
import { mensajeDeError, useActividadDeEstudiante, useTareasDelCurso, type ActividadDelServidor, type CalmaDelServidor, type TareaDelServidor } from '@/api/docenteServidor';
import { NIVELES_CAMINO } from '@/shared/config/niveles';
import { evolucionDe, palabrasDificiles, promedioReciente, resultadosDeJuegos, type ResultadoActividad } from '@/features/docente/components/resultados';
import { estadoParaPantalla, resultadoDeTarea, type EstadoTarea } from '@/features/docente/components/tareas';
import { useDesdeDeActividad } from '@/features/docente/components/useActividadesDelCurso';
import { useCursoStore } from '@/features/docente/useCursoStore';
import type { Alumno } from '@/types';

export interface ProgresoNivel {
  id: string;
  etiqueta: string;
  total: number;
  hechos: number;
  porcentaje: number;
}

const NIVELES = NIVELES_CAMINO.map((n) => ({ id: n.id, etiqueta: `Nivel ${n.letra} · ${n.nombre}` }));

export interface TareaDeAlumno {
  id: string;
  titulo: string;
  /** Fecha límite (AAAA-MM-DD), si tiene. */
  limite?: string;
  /** ISO de cuando se asignó. */
  creada: string;
  estado: EstadoTarea;
  /** % sin ayuda con que la hizo, si ya la hizo. */
  porcentaje: number | null;
}

/** Algo que el niño hizo, escrito en una línea. */
export interface SesionReciente {
  id: string;
  fecha: string;
  lugar: 'liceo' | 'casa';
  detalle: string;
}

const claveDia = (fecha: Date) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;

const haceDias = (iso: string, dias: number) => Date.now() - new Date(iso).getTime() <= dias * 86_400_000;

/** Las tareas del curso que le tocan a este niño, con su estado según el servidor. */
const tareasDe = (alumnoId: string, tareas: TareaDelServidor[], actividad: ActividadDelServidor): TareaDeAlumno[] =>
  tareas
    .flatMap((t) => {
      const suya = t.estudiantes.find((e) => e.id === alumnoId);
      if (!suya) return [];
      const hecha = suya.estado === 'hecha' ? resultadoDeTarea(t, actividad.juegos) : undefined;
      return [
        {
          id: t.id,
          titulo: t.titulo || 'Cuento',
          ...(t.limite ? { limite: t.limite } : {}),
          creada: t.creada_at,
          estado: estadoParaPantalla(suya.estado),
          porcentaje: hecha && hecha.total > 0 ? Math.round((hecha.aciertos / hecha.total) * 100) : null,
        },
      ];
    })
    .sort((a, b) => b.creada.localeCompare(a.creada));

const sesionesRecientes = (a: ActividadDelServidor): SesionReciente[] =>
  [
    ...a.lecturas.map((l) => ({
      id: `lectura-${l.id}`,
      fecha: l.ocurrido_at,
      lugar: l.lugar,
      detalle: `Leyó «${l.titulo}»${l.pagina_hasta ? ` hasta la página ${l.pagina_hasta}` : ''}`,
    })),
    ...a.juegos.map((j) => ({
      id: `juego-${j.id}`,
      fecha: j.ocurrido_at,
      lugar: j.lugar,
      detalle: `Juegos de «${j.titulo}»: ${j.aciertos} de ${j.total} sin ayuda`,
    })),
    ...a.calma.map((c) => ({ id: `calma-${c.id}`, fecha: c.ocurrido_at, lugar: c.lugar, detalle: 'Usó la zona de calma' })),
    ...a.tablero.map((t) => ({
      id: `tablero-${t.id}`,
      fecha: t.ocurrido_at,
      lugar: t.lugar,
      detalle: `Usó el tablero${t.palabras.length > 0 ? `: ${t.palabras.join(', ')}` : ''}`,
    })),
  ]
    .sort((x, y) => y.fecha.localeCompare(x.fecha))
    .slice(0, 6);

export interface FichaDeAlumno {
  alumno: Alumno;
  niveles: ProgresoNivel[];
  actividadPorDia: { etiqueta: string; valor: number }[];
  recientes: SesionReciente[];
  resultados: ResultadoActividad[];
  evolucion: ReturnType<typeof evolucionDe>;
  palabrasDificiles: { palabra: string; veces: number }[];
  sinAyuda: number | null;
  tareas: TareaDeAlumno[];
  cuentosCompletados: number;
  cuentosPublicados: number;
  palabrasEscuchadas: number;
  calmaSemana: number;
  /** Momentos de calma del niño (los de los últimos 60 días que trae el servidor). */
  calma: CalmaDelServidor[];
  sesionesSemana: number;
  ultimoAcceso: string | null;
}

/**
 * Datos de la ficha de un estudiante: progreso por nivel, actividad por día y sesiones recientes. Salen de la actividad
 * que guarda el servidor (los últimos 60 días); el nombre y los ajustes del niño, de este navegador.
 * `ficha` es null mientras carga; si falla, `error` dice por qué y `reintentar` vuelve a pedirla.
 */
export function useFichaAlumno(alumnoId: string) {
  const alumno = useAlumno(alumnoId);
  const cuentos = useCuentos();
  const cursoId = useCursoStore((s) => s.cursoId);
  const desde = useDesdeDeActividad();
  const consulta = useActividadDeEstudiante(alumnoId, desde);
  const tareas = useTareasDelCurso(cursoId);
  const actividad = consulta.data;
  const tareasDelCurso = tareas.data;

  const ficha = useMemo((): FichaDeAlumno | null => {
    if (!alumno || !cuentos || !actividad) return null;

    const completados = new Set(actividad.progresos.filter((p) => p.completado).map((p) => p.cuento));
    const publicados = cuentos.filter((c) => c.estado === 'publicado');

    const niveles: ProgresoNivel[] = NIVELES.map((n) => {
      const delNivel = publicados.filter((c) => c.nivelId === n.id);
      const hechos = delNivel.filter((c) => c.id && completados.has(c.id)).length;
      return { ...n, total: delNivel.length, hechos, porcentaje: delNivel.length ? Math.round((hechos / delNivel.length) * 100) : 0 };
    });

    const hoy = new Date();
    const fechas = [
      ...actividad.ingresos.map((i) => i.inicio_at),
      ...actividad.lecturas.map((l) => l.ocurrido_at),
      ...actividad.juegos.map((j) => j.ocurrido_at),
      ...actividad.tablero.map((t) => t.ocurrido_at),
      ...actividad.progresos.map((p) => p.ultimo_acceso_at),
    ];
    const actividadPorDia = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(hoy);
      d.setDate(hoy.getDate() - (6 - i));
      const corto = d.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '');
      return {
        etiqueta: corto.charAt(0).toUpperCase() + corto.slice(1),
        valor: fechas.filter((f) => claveDia(new Date(f)) === claveDia(d)).length,
      };
    });

    const resultados = resultadosDeJuegos(actividad.juegos);

    return {
      alumno,
      niveles,
      actividadPorDia,
      recientes: sesionesRecientes(actividad),
      resultados,
      evolucion: evolucionDe(resultados),
      palabrasDificiles: palabrasDificiles(resultados),
      sinAyuda: promedioReciente(resultados),
      tareas: tareasDe(alumnoId, tareasDelCurso ?? [], actividad),
      cuentosCompletados: completados.size,
      cuentosPublicados: publicados.length,
      palabrasEscuchadas: actividad.lecturas.reduce((t, l) => t + (l.palabras_escuchadas ?? 0), 0),
      calma: actividad.calma,
      calmaSemana: actividad.calma.filter((c) => haceDias(c.ocurrido_at, 7)).length,
      // Un día con actividad = una sesión.
      sesionesSemana: actividadPorDia.filter((d) => d.valor > 0).length,
      ultimoAcceso: [...fechas].sort((a, b) => b.localeCompare(a))[0] ?? null,
    };
  }, [alumno, alumnoId, cuentos, actividad, tareasDelCurso]);

  return {
    ficha,
    // Si fallan las tareas no se dan por «sin tareas»: se dice, para que la ficha no mienta
    error: consulta.error
      ? mensajeDeError(consulta.error, 'No se pudo cargar la actividad del estudiante.')
      : tareas.error
        ? mensajeDeError(tareas.error, 'No se pudieron cargar las tareas del estudiante.')
        : null,
    reintentar: () => {
      if (consulta.error) void consulta.refetch();
      if (tareas.error) void tareas.refetch();
    },
  };
}
