import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { MosaicoAlumnos } from '@/features/acceso/pages/MosaicoAlumnos';

vi.mock('@/api', () => ({ useAlumnos: () => [], obtenerAlumno: vi.fn() }));
vi.mock('@/app/layouts/MainLayout', () => ({ MainLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

describe('MosaicoAlumnos sin estudiantes', () => {
  it('muestra un texto breve para la docente y ningún botón de alumno', () => {
    render(
      <MemoryRouter>
        <MosaicoAlumnos />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Aún no hay estudiantes/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
