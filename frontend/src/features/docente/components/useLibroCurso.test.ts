import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FilaDeResumen, ResumenDelServidor } from '@/api/docenteServidor';
import { useLibroCurso } from '@/features/docente/components/useLibroCurso';

const hoy = new Date().toISOString();
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

const fila = (extra: Partial<FilaDeResumen> & Pick<FilaDeResumen, 'estudiante_id' | 'nombre'>): FilaDeResumen => ({
  inicial_apellido: null,
  ultimo_ingreso_at: null,
  lugar_ultimo: null,
  ultima_actividad_at: null,
  cuentos_completados: 0,
  cuentos_completados_total: 0,
  nivel_mas_alto: null,
  lecturas: 0,
  palabras_escuchadas: 0,
  juegos: { sesiones: 0, aciertos: 0, total: 0 },
  momentos_calma: 0,
  usos_tablero: 0,
  semana: [false, false, false, false, false, false, false],
  palabras_dificiles: [],
  tareas_atrasadas: 0,
  ...extra,
});

const FECHAS = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86_400_000).toISOString().slice(0, 10));

const resumen = (dias: number, completados = 1): ResumenDelServidor => ({
  dias,
  desde: FECHAS[0],
  semana: FECHAS,
  estudiantes: [
    fila({
      estudiante_id: 'a1',
      nombre: 'Ana',
      inicial_apellido: 'R',
      ultimo_ingreso_at: hoy,
      ultima_actividad_at: hoy,
      cuentos_completados: completados,
      cuentos_completados_total: 3,
      nivel_mas_alto: 'B',
      juegos: { sesiones: 2, aciertos: 2, total: 10 },
      palabras_dificiles: ['sapo', 'luna'],
      momentos_calma: dias === 1 ? 1 : 2,
      semana: [false, false, false, false, true, false, true],
      palabras_escuchadas: 12,
    }),
    fila({ estudiante_id: 'a2', nombre: 'Beto', inicial_apellido: 'S' }),
    fila({ estudiante_id: 'a3', nombre: 'Cata' }),
  ],
  cuentos_por_dia: FECHAS.map((fecha, i) => ({ fecha, valor: i === 6 ? 1 : 0 })),
  pictogramas_mas_usados: [],
});

vi.mock('@/api', () => ({
  useAlumnos: () => [
    { id: 'a1', nombre: 'Ana', apellido: 'R', temaId: 'suave', personajeId: 'oso', fechaCreacion: hace(30) },
    { id: 'a2', nombre: 'Beto', apellido: 'S', temaId: 'suave', personajeId: 'oso', fechaCreacion: hace(30) },
    // Recién agregada: aún no entra, pero no es motivo de alarma
    { id: 'a3', nombre: 'Cata', apellido: '', temaId: 'suave', personajeId: 'oso', fechaCreacion: hoy },
  ],
}));

vi.mock('@/api/docenteServidor', () => ({
  mensajeDeError: (e: unknown, respaldo: string) => (e instanceof Error ? e.message : respaldo),
  // 7 días: la semana; 14 días: con 4 cuentos más de la semana anterior; 1 día: solo hoy
  useResumenDelCurso: (_cursoId: string | null, dias: number) => ({
    data: resumen(dias, dias === 14 ? 5 : 1),
    error: null,
    refetch: vi.fn(),
  }),
}));

describe('useLibroCurso: los indicadores cuadran entre sí', () => {
  it('toma del resumen del servidor los mismos 7 días de los cuadros', () => {
    const { result } = renderHook(() => useLibroCurso());
    const libro = result.current.libro!;

    expect(libro.total).toBe(3);
    expect(libro.leyeronHoy).toBe(1);
    expect(libro.activosSemana).toBe(1);
    // Ana tuvo actividad 2 días distintos: 2 sesiones, igual que sus cuadros azules
    expect(libro.sesionesSemana).toBe(2);
    expect(libro.cuentosSemana).toBe(1);
    expect(libro.cuentosPorDia.reduce((t, d) => t + d.valor, 0)).toBe(libro.cuentosSemana);
    expect(libro.cuentosSemanaAnterior).toBe(4);
    expect(libro.calmaSemana).toBe(2);
    expect(libro.calmaHoy).toBe(1);
    expect(libro.palabrasEscuchadas).toBe(12);
  });

  it('adapta la fila de cada niño: nivel, cuentos, juegos sin ayuda y palabras que cuestan', () => {
    const { result } = renderHook(() => useLibroCurso());
    const ana = result.current.libro!.filas.find((f) => f.alumno.id === 'a1')!;

    expect(ana).toMatchObject({ nivel: 'B', cuentos: 3, sinAyuda: 20, palabrasDificiles: ['sapo', 'luna'], calmaSemana: 2 });
    expect(ana.motivos).toContain('le cuestan los juegos (20 % sin ayuda)');
    expect(ana.estado).toBe('atencion');
  });

  it('quien se agregó hace poco y aún no entra sale como «nuevo», sin aviso; quien lleva tiempo, «sin actividad»', () => {
    const { result } = renderHook(() => useLibroCurso());
    const fila = (id: string) => result.current.libro!.filas.find((f) => f.alumno.id === id)!;

    expect(fila('a3')).toMatchObject({ estado: 'nuevo', motivos: [] });
    expect(fila('a2')).toMatchObject({ estado: 'sin_actividad', motivos: ['aún no ha entrado'] });
    expect(result.current.libro!.notas.map((n) => n.alumnoId)).not.toContain('a3');
  });
});
