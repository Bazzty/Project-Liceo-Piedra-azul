import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ResumenCurso } from '@/features/docente/components/ResumenCurso';
import { ROUTES } from '@/app/routes';

vi.mock('@/api', () => ({
  useAlumnos: () => [],
  useCuentos: () => [],
  useProgresos: () => [],
  useRegistros: () => [],
}));

describe('ResumenCurso sin estudiantes', () => {
  it('avisa con amabilidad y lleva a Estudiantes, sin cifras rotas', () => {
    const { container } = render(
      <MemoryRouter>
        <ResumenCurso />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Aún no hay estudiantes\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Agrégalos en Estudiantes/ })).toHaveAttribute('href', ROUTES.profesorEstudiantes);
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity|Datos de demostración/);
  });
});
