import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlumnosPanel } from '@/features/docente/components/AlumnosPanel';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAuthStore } from '@/shared/store/useAuthStore';
import type { CursoDelServidor } from '@/api/servidor';

const curso = (id: string, nombre: string): CursoDelServidor => ({ id, nombre, anio: 2026 }) as CursoDelServidor;

vi.mock('@/api/servidor', async (original) => ({
  ...(await original<typeof import('@/api/servidor')>()),
  crearCurso: vi.fn(async (d: { nombre: string; anio: number }) => curso('c2', d.nombre)),
}));
vi.mock('@/features/docente/components/useLibroCurso', () => ({
  useLibroCurso: () => ({ libro: { filas: [], total: 0 }, error: null, reintentar: vi.fn() }),
}));
vi.mock('@/features/docente/components/EstudiantesDeBaja', () => ({ EstudiantesDeBaja: () => null }));

describe('AlumnosPanel: crear un curso', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { id: 'd1', role: 'docente' } as never });
    useCursoStore.setState({ cursos: [curso('c1', 'Kínder A')], cursoId: 'c1', cargado: true });
  });

  it('avisa que el panel pasó al curso nuevo, que el anterior sigue guardado, y permite volver', async () => {
    render(
      <MemoryRouter>
        <AlumnosPanel />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Nuevo curso' }));
    await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Kínder B');
    await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));

    const aviso = await screen.findByText(/Creaste el curso/);
    expect(aviso).toHaveTextContent('Creaste el curso «Kínder B · 2026» y ahora lo estás viendo.');
    expect(aviso).toHaveTextContent('«Kínder A · 2026» y sus estudiantes siguen guardados.');
    expect(useCursoStore.getState().cursos.map((c) => c.id)).toEqual(['c2', 'c1']);

    await userEvent.click(screen.getByRole('button', { name: 'Volver a Kínder A · 2026' }));
    expect(useCursoStore.getState().cursoId).toBe('c1');
    expect(screen.queryByText(/Creaste el curso/)).not.toBeInTheDocument();
  });
});
