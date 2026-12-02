import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ResumenCurso } from '@/features/docente/components/ResumenCurso';
import { ROUTES } from '@/app/routes';

const estado = vi.hoisted(() => ({ resumen: { data: undefined as unknown, error: null as Error | null } }));

vi.mock('@/api', () => ({ useAlumnos: () => [] }));
vi.mock('@/api/docenteServidor', () => ({
  mensajeDeError: (e: unknown, respaldo: string) => (e instanceof Error ? e.message : respaldo),
  useResumenDelCurso: () => ({ ...estado.resumen, refetch: vi.fn() }),
  useTareasDelCurso: () => ({ data: [] }),
}));
vi.mock('@/features/docente/components/CalendarioCurso', () => ({ CalendarioCurso: () => null }));

const vacio = { dias: 7, desde: '2026-11-26', semana: [], estudiantes: [], cuentos_por_dia: [], pictogramas_mas_usados: [] };

const abrir = () =>
  render(
    <MemoryRouter>
      <ResumenCurso />
    </MemoryRouter>,
  );

describe('ResumenCurso', () => {
  it('sin estudiantes avisa con amabilidad y lleva a Estudiantes, sin cifras rotas', () => {
    estado.resumen = { data: vacio, error: null };
    const { container } = abrir();

    expect(screen.getByText(/Aún no hay estudiantes\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Agrégalos en Estudiantes/ })).toHaveAttribute('href', ROUTES.profesorEstudiantes);
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity|Datos de demostración/);
  });

  it('mientras carga lo anuncia como estado, no como error', () => {
    estado.resumen = { data: undefined, error: null };
    abrir();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando resumen…');
  });

  it('si el servidor falla, lo dice y ofrece reintentar', () => {
    estado.resumen = { data: undefined, error: new Error('No hay conexión con el servidor.') };
    abrir();

    expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión con el servidor.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
