import { useMemo } from 'react';
import type { Alumno } from '@/types';
import { useAlumnos, useCuentos, useProgresos, useRegistros } from '@/api';
import { NIVELES_CAMINO } from '@/shared/config/niveles';
import { palabrasDificiles, promedioReciente, resultadosDeRegistros } from '@/features/docente/components/resultados';
import { UMBRALES } from '@/features/docente/components/umbrales';
import { esParaAlumno, estadoTarea } from '@/features/tareas/estadoTarea';
import { useAsignacionesStore } from '@/features/tareas/useAsignacionesStore';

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
  cuentosSemanaAnterior: number;
  sesionesSemana: number;
  palabrasEscuchadas: number;
  calmaSemana: number;
  calmaHoy: number;
  cuentosPorDia: { etiqueta: string; valor: number }[];
  notas: NotaDelDia[];
}

const claveDia = (fecha: Date) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;

const DIA_MS = 86_400_000;
const inicioDelDia = (fecha: Date) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()).getTime();

const etiquetaDia = (fecha: Date) => {
  const corto = fecha.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '');
  return corto.charAt(0).toUpperCase() + corto.slice(1);
};

/**
 * Datos del "libro del curso": una fila por estudiante con sus últimos 7 días, indicadores de la semana
 * y las notas del día (a quién apoyar primero). Se calcula en vivo desde IndexedDB.
 */
export function useLibroCurso(): LibroCurso | null {
  const alumnos = useAlumnos();
  const cuentos = useCuentos();
  const progresos = useProgresos();
  const registros = useRegistros();
  const asignaciones = useAsignacionesStore((s) => s.asignaciones);

  return useMemo(() => {
    if (!alumnos || !cuentos || !progresos || !registros) return null;

    const hoy = new Date();
    const dias = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(hoy);
      d.setDate(hoy.getDate() - (6 - i));
      return d;
    });
    const nivelDeCuento = new Map(cuentos.map((c) => [c.id, c.nivelId]));

    const filas: FilaLibro[] = alumnos.map((alumno) => {
      const fechas = [
        ...registros.filter((r) => r.alumnoId === alumno.id && r.tipo !== 'calma').map((r) => r.fecha),
        ...progresos.filter((p) => p.alumnoId === alumno.id).map((p) => p.fechaUltimoAcceso),
      ];
      const conActividad = new Set(fechas.map((f) => claveDia(new Date(f))));
      const semana = dias.map((d) => conActividad.has(claveDia(d)));
      const ultimoAcceso = fechas.sort((a, b) => b.localeCompare(a))[0] ?? null;
      const diasSinActividad = ultimoAcceso
        ? Math.round((inicioDelDia(hoy) - inicioDelDia(new Date(ultimoAcceso))) / DIA_MS)
        : null;
      const completados = new Set(progresos.filter((p) => p.alumnoId === alumno.id && p.completado).map((p) => p.cuentoId));
      const diasActivos = semana.filter(Boolean).length;

      // Quien llegó hace menos de una semana aún no tiene una semana completa que comparar.
      const diasEnElCurso = Math.round((inicioDelDia(hoy) - inicioDelDia(new Date(alumno.fechaCreacion))) / DIA_MS);
      const reciente = Number.isFinite(diasEnElCurso) && diasEnElCurso < 7;

      let estado: EstadoAlumno = 'al_dia';
      if (diasSinActividad === null) estado = reciente && diasEnElCurso < UMBRALES.diasSinEntrar ? 'nuevo' : 'sin_actividad';
      else if (diasSinActividad >= UMBRALES.diasSinEntrar) estado = 'sin_actividad';
      else if (!reciente && diasActivos <= UMBRALES.diasActivosMinimos) estado = 'atencion';

      // Cómo le va en los juegos y si dejó tareas sin hacer
      const delAlumno = registros.filter((r) => r.alumnoId === alumno.id);
      const resultados = resultadosDeRegistros(delAlumno, cuentos);
      const sinAyuda = promedioReciente(resultados);
      const dificiles = palabrasDificiles(resultados, 3).map((d) => d.palabra);
      const tareasVencidas = asignaciones.filter(
        (a) => alumno.id && esParaAlumno(a, alumno.id) && estadoTarea(a, alumno.id, registros) === 'vencida',
      ).length;
      const calmaSemana = delAlumno.filter((r) => r.tipo === 'calma' && dias.some((d) => claveDia(d) === claveDia(new Date(r.fecha)))).length;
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
        nivel: NIVELES_CAMINO.filter((n) => [...completados].some((id) => nivelDeCuento.get(id) === n.id)).at(-1)?.letra ?? 'A',
        semana,
        cuentos: completados.size,
        ultimoAcceso,
        diasSinActividad,
        estado,
        sinAyuda,
        palabrasDificiles: dificiles,
        tareasVencidas,
        calmaSemana,
        motivos,
      };
    });

    // Todos los indicadores usan la misma base: solo los estudiantes del curso y los mismos 7 días de calendario
    // que muestran los cuadros de cada fila (hoy incluido). Así las cifras cuadran entre sí.
    const delCurso = new Set(alumnos.map((a) => a.id));
    const diasSemana = new Set(dias.map(claveDia));
    const diasSemanaAnterior = new Set(
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(hoy);
        d.setDate(hoy.getDate() - (13 - i));
        return claveDia(d);
      }),
    );
    const enSemana = (iso: string) => diasSemana.has(claveDia(new Date(iso)));
    const completadosConFecha = progresos.filter((p) => p.completado && delCurso.has(p.alumnoId));
    const registrosDelCurso = registros.filter((r) => delCurso.has(r.alumnoId));
    const cuentosPorDia = dias.map((d) => ({
      etiqueta: etiquetaDia(d),
      valor: completadosConFecha.filter((p) => claveDia(new Date(p.fechaUltimoAcceso)) === claveDia(d)).length,
    }));
    const cuentosSemana = cuentosPorDia.reduce((t, d) => t + d.valor, 0);
    const cuentosSemanaAnterior = completadosConFecha.filter((p) => diasSemanaAnterior.has(claveDia(new Date(p.fechaUltimoAcceso)))).length;
    const calmaDelCurso = registrosDelCurso.filter((r) => r.tipo === 'calma');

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
      // Un día con actividad de un estudiante = una sesión (la app no registra el inicio de sesión por separado).
      sesionesSemana: filas.reduce((t, f) => t + f.semana.filter(Boolean).length, 0),
      calmaSemana: calmaDelCurso.filter((r) => enSemana(r.fecha)).length,
      calmaHoy: calmaDelCurso.filter((r) => claveDia(new Date(r.fecha)) === claveDia(hoy)).length,
      palabrasEscuchadas: registrosDelCurso.reduce((t, r) => t + (r.palabrasEscuchadas ?? 0), 0),
      cuentosPorDia,
      notas,
    };
  }, [alumnos, cuentos, progresos, registros, asignaciones]);
}
