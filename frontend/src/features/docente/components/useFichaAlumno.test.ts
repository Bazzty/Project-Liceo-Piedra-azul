import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ActividadDelServidor, TareaDelServidor } from '@/api/docenteServidor';
import { useFichaAlumno } from '@/features/docente/components/useFichaAlumno';

const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

const evento = (id: string, dias: number) => ({ id, ingreso_id: null, lugar: 'liceo' as const, ocurrido_at: hace(dias) });

const actividad: ActividadDelServidor = {
  desde: '2026-10-01',
  progresos: [{ cuento: 'vocal-a', titulo: 'La vocal A', completado: true, pagina_actual: 4, ultimo_acceso_at: hace(1) }],
  ingresos: [{ id: 'i1', lugar: 'liceo', inicio_at: hace(0), fin_at: null }],
  lecturas: [{ ...evento('l1', 1), cuento: 'vocal-a', titulo: 'La vocal A', pagina_hasta: 4, palabras_escuchadas: 9 }],
  juegos: [
    { ...evento('j1', 0), cuento: 'vocal-a', titulo: 'La vocal A', aciertos: 3, total: 4, descanso: false, dificiles: ['sapo'] },
    { ...evento('j0', 20), cuento: 'sapo', titulo: 'El sapo', aciertos: 1, total: 5, descanso: true, dificiles: ['sapo', 'luna'] },
  ],
  calma: [{ ...evento('c1', 2), animo: 'mejor', segundos: 60, actividades: ['respirar'] }, { ...evento('c2', 30), animo: null, segundos: 30, actividades: [] }],
  tablero: [{ ...evento('t1', 3), pictogramas: ['agua'], palabras: ['agua'] }],
};

const tarea: TareaDelServidor = {
  id: 't1',
  curso_id: 'c1',
  cuento: 'vocal-a',
  titulo: 'La vocal A',
  para_todo_el_curso: true,
  limite: '2026-12-10',
  nota: null,
  creada_at: hace(5),
  estudiantes: [{ id: 'a1', estado: 'hecha' }, { id: 'a2', estado: 'pendiente' }],
};

vi.mock('@/api', () => ({
  useAlumno: () => ({ id: 'a1', nombre: 'Ana', apellido: 'R', temaId: 'suave', fechaCreacion: hace(40) }),
  useCuentos: () => [
    { id: 'vocal-a', nivelId: 'nivel-a', titulo: 'La vocal A', estado: 'publicado', paginas: [] },
    { id: 'sapo', nivelId: 'nivel-a', titulo: 'El sapo', estado: 'publicado', paginas: [] },
    { id: 'borrador', nivelId: 'nivel-a', titulo: 'Borrador', estado: 'borrador', paginas: [] },
  ],
}));
const tareasServidor = vi.hoisted(() => ({ error: null as Error | null, refetch: vi.fn() }));

vi.mock('@/api/docenteServidor', async (original) => ({
  ...(await original<typeof import('@/api/docenteServidor')>()),
  useActividadDeEstudiante: () => ({ data: actividad, error: null, refetch: vi.fn() }),
  useTareasDelCurso: () => ({ data: tareasServidor.error ? undefined : [tarea], error: tareasServidor.error, refetch: tareasServidor.refetch }),
}));

describe('useFichaAlumno con la actividad del servidor', () => {
  it('arma los indicadores, los niveles, los resultados y las sesiones recientes', () => {
    const { result } = renderHook(() => useFichaAlumno('a1'));
    const ficha = result.current.ficha!;

    expect(ficha.cuentosCompletados).toBe(1);
    expect(ficha.cuentosPublicados).toBe(2);
    expect(ficha.palabrasEscuchadas).toBe(9);
    expect(ficha.calmaSemana).toBe(1);
    expect(ficha.resultados.map((r) => [r.titulo, r.porcentaje])).toEqual([['La vocal A', 75], ['El sapo', 20]]);
    expect(ficha.palabrasDificiles[0]).toEqual({ palabra: 'sapo', veces: 2 });
    expect(ficha.sinAyuda).toBe(Math.round((4 / 9) * 100));
    expect(ficha.recientes[0]).toMatchObject({ detalle: 'Juegos de «La vocal A»: 3 de 4 sin ayuda' });
    expect(ficha.recientes.map((r) => r.detalle)).toContain('Usó el tablero: agua');
    expect(ficha.sesionesSemana).toBeGreaterThanOrEqual(3);
  });

  it('muestra solo las tareas de este niño con el estado del servidor y su resultado', () => {
    const { result } = renderHook(() => useFichaAlumno('a1'));

    expect(result.current.ficha!.tareas).toEqual([
      { id: 't1', titulo: 'La vocal A', limite: '2026-12-10', creada: tarea.creada_at, estado: 'hecha', porcentaje: 75 },
    ]);
  });

  it('a quien no le tocó la tarea no se la muestra', () => {
    const { result } = renderHook(() => useFichaAlumno('a3'));

    expect(result.current.ficha!.tareas).toEqual([]);
  });

  it('si fallan las tareas lo dice en vez de mostrarlas como «sin tareas», y reintenta', () => {
    tareasServidor.error = new Error('No hay conexión con el servidor.');
    try {
      const { result } = renderHook(() => useFichaAlumno('a1'));
      expect(result.current.error).toBe('No hay conexión con el servidor.');
      result.current.reintentar();
      expect(tareasServidor.refetch).toHaveBeenCalled();
    } finally {
      tareasServidor.error = null;
    }
  });
});
