import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useLibroCurso } from '@/features/docente/components/useLibroCurso';

const hoy = new Date().toISOString();
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

vi.mock('@/api', () => ({
  useAlumnos: () => [
    { id: 'a1', nombre: 'Ana', apellido: 'R', temaId: 'suave', personajeId: 'oso', fechaCreacion: hace(30) },
    { id: 'a2', nombre: 'Beto', apellido: 'S', temaId: 'suave', personajeId: 'oso', fechaCreacion: hace(30) },
    // Recién agregada: aún no entra, pero no es motivo de alarma
    { id: 'a3', nombre: 'Cata', apellido: '', temaId: 'suave', personajeId: 'oso', fechaCreacion: hoy },
  ],
  useCuentos: () => [],
  useProgresos: () => [
    { alumnoId: 'a1', cuentoId: 'c1', completado: true, paginaActual: 1, fechaUltimoAcceso: hoy },
    // De un estudiante que ya no está en el curso: no debe sumar
    { alumnoId: 'ya-no-esta', cuentoId: 'c1', completado: true, paginaActual: 1, fechaUltimoAcceso: hoy },
  ],
  useRegistros: () => [
    { alumnoId: 'a1', tipo: 'lectura', detalle: 'Leyó', lugar: 'liceo', fecha: hoy },
    { alumnoId: 'a1', tipo: 'lectura', detalle: 'Leyó', lugar: 'liceo', fecha: hace(2) },
    { alumnoId: 'ya-no-esta', tipo: 'calma', detalle: 'Calma', lugar: 'liceo', fecha: hoy },
    { alumnoId: 'ya-no-esta', tipo: 'sesion', detalle: 'Sesión', lugar: 'liceo', fecha: hoy },
  ],
}));

describe('useLibroCurso: los indicadores cuadran entre sí', () => {
  it('cuenta solo a los estudiantes del curso y los mismos 7 días de los cuadros', () => {
    const { result } = renderHook(() => useLibroCurso());
    const libro = result.current!;

    expect(libro.total).toBe(3);
    expect(libro.leyeronHoy).toBe(1);
    expect(libro.activosSemana).toBe(1);
    // Ana tuvo actividad 2 días distintos: 2 sesiones, igual que sus cuadros azules
    expect(libro.sesionesSemana).toBe(2);
    expect(libro.cuentosSemana).toBe(1);
    expect(libro.cuentosPorDia.reduce((t, d) => t + d.valor, 0)).toBe(libro.cuentosSemana);
    expect(libro.calmaSemana).toBe(0);
  });

  it('quien se agregó hace poco y aún no entra sale como «nuevo», sin aviso; quien lleva tiempo, «sin actividad»', () => {
    const { result } = renderHook(() => useLibroCurso());
    const fila = (id: string) => result.current!.filas.find((f) => f.alumno.id === id)!;

    expect(fila('a3')).toMatchObject({ estado: 'nuevo', motivos: [] });
    expect(fila('a2')).toMatchObject({ estado: 'sin_actividad', motivos: ['aún no ha entrado'] });
    expect(result.current!.notas.map((n) => n.alumnoId)).not.toContain('a3');
  });
});
