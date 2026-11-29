import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TarjetasPage } from '@/features/docente/pages/TarjetasPage';

vi.mock('@/api', () => ({ useAlumnos: () => [] }));
vi.mock('@/features/docente/AdminLayout', () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

describe('TarjetasPage sin estudiantes', () => {
  it('avisa que aún no hay estudiantes y no se rompe', () => {
    render(
      <MemoryRouter>
        <TarjetasPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Aún no hay estudiantes/)).toBeInTheDocument();
    expect(screen.getByText('0 estudiantes · todas las tarjetas activas')).toBeInTheDocument();
  });
});
