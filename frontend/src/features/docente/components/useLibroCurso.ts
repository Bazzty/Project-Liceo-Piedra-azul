import { useMemo } from 'react';
import type { Alumno } from '@/types';
import { useAlumnos } from '@/api';
import { mensajeDeError, useResumenDelCurso, type FilaDeResumen } from '@/api/docenteServidor';
import { NIVELES_CAMINO } from '@/shared/config/niveles';
import { UMBRALES } from '@/features/docente/components/umbrales';
import { useCursoStore } from '@/features/docente/useCursoStore';

/** «nuevo»: se agregó hace poco y aún no entra; no es motivo de alarma. */
export type EstadoAlumno = 'al_dia' | 'atencion' | 'sin_actividad' | 'nuevo';

export interface FilaLibro {
  alumno: Alumno;
  /** Letra del nivel más avanzado en el que completó un cuento (A si aún no completa ninguno). */
  nivel: string;
  /** Un valor por día, de hace 6 días a hoy: ¿hubo actividad ese día? */
  semana: boolean[];
  cuentos: number;
  ultimoAcceso: string | null;
  diasSinActividad: number | null;
  estado: EstadoAlumno;
  /** % de juegos sin ayuda en sus últimas sesiones (null si aún no juega). */
  sinAyuda: number | null;
  /** Palabras que más le cuestan. */
  palabrasDificiles: string[];
  tareasVencidas: number;
  /** Veces que usó la zona de calma en los últimos 7 días. */
  calmaSemana: number;
  /** Razones por las que conviene apoyarlo, de la más grave a la menos (vacío si va al día). */
  motivos: string[];
}

export interface NotaDelDia {
  alumnoId?: string;
  estado: EstadoAlumno;
  titulo: string;
  consejo: string;
  motivos: string[];
  /** Palabras para reforzar con una tarea. */
  refuerzo: string[];
}

export interface LibroCurso {
  filas: FilaLibro[];
  total: number;
  leyeronHoy: number;
  activosSemana: number;
  cuentosSemana: number;
  /** null si el servidor no pudo dar la semana anterior. */
  cuentosSemanaAnterior: number | null;
  sesionesSemana: number;
  palabrasEscuchadas: number;
  calmaSemana: number;
  /** null si el servidor no pudo dar el día de hoy. */
  calmaHoy: number | null;
  cuentosPorDia: { etiqueta: string; valor: number }[];
  notas: NotaDelDia[];
}

const DIA_MS = 86_400_000;
const inicioDelDia = (fecha: Date) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()).getTime();

const etiquetaDia = (fecha: Date) => {
  const corto = fecha.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '');
  return corto.charAt(0).toUpperCase() + corto.slice(1);
};

/** La letra del nivel más alto: el servidor puede mandar la letra o el id del nivel. */
const letraDeNivel = (valor: string | null): string => {
  if (!valor) return 'A';
  return NIVELES_CAMINO.find((n) => n.id === valor || n.letra === valor)?.letra ?? valor;
};

const sinAyudaDe = (j: FilaDeResumen['juegos']): number | null => (j.total > 0 ? Math.round((j.aciertos / j.total) * 100) : null);

const masReciente = (...fechas: (string | null)[]): string | null => fechas.filter((f): f is string => Boolean(f)).sort((a, b) => b.localeCompare(a))[0] ?? null;

const suma = (filas: FilaDeResumen[], campo: (f: FilaDeResumen) => number) => filas.reduce((t, f) => t + campo(f), 0);

/**
 * Datos del "libro del curso": una fila por estudiante con sus últimos 7 días, indicadores de la semana
 * y las notas del día (a quién apoyar primero). Salen del resumen del curso que calcula el servidor; el nombre,
 * el avatar y la fecha de ingreso de cada niño, de este navegador.
 * `libro` es null mientras carga; si falla, `error` dice por qué y `reintentar` vuelve a pedirlo.
 */
export function useLibroCurso() {
  const alumnos = useAlumnos();
  const cursoId = useCursoStore((s) => s.cursoId);
  const semana = useResumenDelCurso(cursoId, 7);
  // La semana anterior y hoy se sacan de resumenes de 14 y 1 día; si no llegan, solo se omite esa nota.
  const dosSemanas = useResumenDelCurso(cursoId, 14);
  const hoyResumen = useResumenDelCurso(cursoId, 1);
  const resumen = semana.data;
  const catorce = dosSemanas.data;
  const unDia = hoyResumen.data;

  const libro = useMemo((): LibroCurso | null => {
    if (!alumnos || !resumen) return null;

    const hoy = new Date();
    const alumnoPorId = new Map(alumnos.map((a) => [a.id, a]));

    const filas: FilaLibro[] = resumen.estudiantes.map((r) => {
      const alumno: Alumno = alumnoPorId.get(r.estudiante_id) ?? {
        id: r.estudiante_id,
        nombre: r.nombre,
        apellido: r.inicial_apellido ?? '',
        temaId: 'suave',
        fechaCreacion: '',
      };
      const semanaDelNino = Array.from({ length: 7 }, (_, i) => Boolean(r.semana[i]));
      const ultimoAcceso = masReciente(r.ultima_actividad_at, r.ultimo_ingreso_at);
      const diasSinActividad = ultimoAcceso ? Math.round((inicioDelDia(hoy) - inicioDelDia(new Date(ultimoAcceso))) / DIA_MS) : null;
      const diasActivos = semanaDelNino.filter(Boolean).length;

      // Quien llegó hace menos de una semana aún no tiene una semana completa que comparar.
      const diasEnElCurso = Math.round((inicioDelDia(hoy) - inicioDelDia(new Date(alumno.fechaCreacion))) / DIA_MS);
      const reciente = Number.isFinite(diasEnElCurso) && diasEnElCurso < 7;

      let estado: EstadoAlumno = 'al_dia';
      if (diasSinActividad === null) estado = reciente && diasEnElCurso < UMBRALES.diasSinEntrar ? 'nuevo' : 'sin_actividad';
      else if (diasSinActividad >= UMBRALES.diasSinEntrar) estado = 'sin_actividad';
      else if (!reciente && diasActivos <= UMBRALES.diasActivosMinimos) estado = 'atencion';

      // Cómo le va en los juegos y si dejó tareas sin hacer
      const sinAyuda = sinAyudaDe(r.juegos);
      const tareasVencidas = r.tareas_atrasadas ?? 0;
      const calmaSemana = r.momentos_calma ?? 0;
      const lecturaBaja = sinAyuda !== null && sinAyuda < UMBRALES.porcentajeSinAyudaBajo;

      const motivos: string[] = [];
      if (estado === 'sin_actividad') motivos.push(diasSinActividad === null ? 'aún no ha entrado' : `${diasSinActividad} días sin entrar`);
      else if (estado === 'atencion') motivos.push(diasActivos === 0 ? 'sin sesiones esta semana' : `solo ${diasActivos} ${diasActivos === 1 ? 'día' : 'días'} con actividad esta semana`);
      if (lecturaBaja) motivos.push(`le cuestan los juegos (${sinAyuda} % sin ayuda)`);
      if (tareasVencidas > 0) motivos.push(`${tareasVencidas} ${tareasVencidas === 1 ? 'tarea vencida' : 'tareas vencidas'}`);
      if (calmaSemana >= UMBRALES.calmaVecesAviso) motivos.push(`usó la calma ${calmaSemana} veces esta semana`);
      if (estado === 'al_dia' && motivos.length > 0) estado = 'atencion';

      return {
        alumno,
        nivel: letraDeNivel(r.nivel_mas_alto),
        semana: semanaDelNino,
        cuentos: r.cuentos_completados_total ?? r.cuentos_completados ?? 0,
        ultimoAcceso,
        diasSinActividad,
        estado,
        sinAyuda,
        palabrasDificiles: (r.palabras_dificiles ?? []).slice(0, 3),
        tareasVencidas,
        calmaSemana,
        motivos,
      };
    });

    // Todos los indicadores usan la misma base: los estudiantes del curso y los mismos 7 días de calendario
    // que muestran los cuadros de cada fila (hoy incluido). Así las cifras cuadran entre sí.
    const fechasSemana = resumen.semana?.length === 7 ? resumen.semana.map((f) => new Date(`${f}T12:00:00`)) : null;
    const cuentosPorDia = Array.from({ length: 7 }, (_, i) => {
      const d = fechasSemana?.[i] ?? new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (6 - i));
      const dato = resumen.cuentos_por_dia.find((c) => c.fecha === resumen.semana?.[i]) ?? resumen.cuentos_por_dia.at(i - 7);
      return { etiqueta: etiquetaDia(d), valor: dato?.valor ?? 0 };
    });
    const cuentosSemana = cuentosPorDia.reduce((t, d) => t + d.valor, 0);
    const cuentosSemanaAnterior = catorce ? Math.max(0, suma(catorce.estudiantes, (f) => f.cuentos_completados ?? 0) - suma(resumen.estudiantes, (f) => f.cuentos_completados ?? 0)) : null;

    const gravedad: Record<EstadoAlumno, number> = { sin_actividad: 0, atencion: 1, al_dia: 2, nuevo: 3 };
    const CONSEJOS: Record<EstadoAlumno, string> = {
      sin_actividad: 'Revisa si tiene su tarjeta o conversa con su familia.',
      atencion: 'Acompaña su sesión en el laboratorio para retomar el ritmo.',
      al_dia: '',
      nuevo: '',
    };
    const notas: NotaDelDia[] = filas
      .filter((f) => f.motivos.length > 0)
      .sort((a, b) => gravedad[a.estado] - gravedad[b.estado] || b.motivos.length - a.motivos.length || (b.diasSinActividad ?? 99) - (a.diasSinActividad ?? 99))
      .slice(0, 4)
      .map((f) => {
        const apoyoEnJuegos = f.sinAyuda !== null && f.sinAyuda < UMBRALES.porcentajeSinAyudaBajo;
        return {
          alumnoId: f.alumno.id,
          estado: f.estado,
          titulo: f.alumno.nombre,
          consejo: f.motivos[0].startsWith('usó la calma')
            ? 'Conversa con el niño o la niña: mira cuándo busca la calma y qué la antecede.'
            : apoyoEnJuegos && f.palabrasDificiles.length > 0
            ? `Refuerza con una tarea: ${f.palabrasDificiles.join(', ')}.`
            : CONSEJOS[f.estado] || 'Revisa su ficha y deja una tarea de refuerzo.',
          motivos: f.motivos,
          refuerzo: f.palabrasDificiles,
        };
      });

    return {
      filas,
      total: filas.length,
      leyeronHoy: filas.filter((f) => f.semana[6]).length,
      activosSemana: filas.filter((f) => f.semana.some(Boolean)).length,
      cuentosSemana,
      cuentosSemanaAnterior,
      // Un día con actividad de un estudiante = una sesión.
      sesionesSemana: filas.reduce((t, f) => t + f.semana.filter(Boolean).length, 0),
      calmaSemana: suma(resumen.estudiantes, (f) => f.momentos_calma ?? 0),
      calmaHoy: unDia ? suma(unDia.estudiantes, (f) => f.momentos_calma ?? 0) : null,
      palabrasEscuchadas: suma(resumen.estudiantes, (f) => f.palabras_escuchadas ?? 0),
      cuentosPorDia,
      notas,
    };
  }, [alumnos, resumen, catorce, unDia]);

  return {
    libro,
    error: semana.error ? mensajeDeError(semana.error, 'No se pudo cargar el resumen del curso.') : null,
    reintentar: () => void semana.refetch(),
  };
}
