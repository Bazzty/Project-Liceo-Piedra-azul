import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLayout } from '@/features/docente/AdminLayout';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAuthStore } from '@/shared/store/useAuthStore';

vi.mock('@/api', () => ({
  sincronizarCuentosSiHaceFalta: vi.fn(async () => undefined),
  sincronizarEstudiantesSiHaceFalta: vi.fn(async () => undefined),
}));
vi.mock('@/shared/components/BotonHablar', () => ({ BotonHablar: () => null }));

const abrirPanel = () =>
  render(
    <MemoryRouter>
      <AdminLayout activeSection="dashboard">
        <p>Contenido</p>
      </AdminLayout>
    </MemoryRouter>,
  );

describe('AdminLayout: cajón del menú (móvil y tablet vertical)', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { id: 'd1', role: 'docente', nombre: 'Ana' } as never });
    useCursoStore.setState({ cursos: [], cursoId: null, cargado: true, cargadoPara: 'd1', cargadoEn: Date.now() });
  });

  it('el fondo que aparece con el menú abierto lo cierra', async () => {
    abrirPanel();
    expect(screen.getAllByRole('button', { name: 'Abrir menú' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Cerrar menú' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    // Con el menú abierto, solo la X de la barra es un botón accesible; el fondo está oculto a los lectores de pantalla
    expect(screen.getAllByRole('button', { name: 'Cerrar menú' })).toHaveLength(1);
    const fondo = document.querySelector('button[aria-hidden="true"]') as HTMLElement;
    expect(fondo).not.toBeNull();

    await userEvent.click(fondo);
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar menú' })).not.toBeInTheDocument();
  });

  it('Escape cierra el menú abierto', async () => {
    abrirPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getAllByRole('button', { name: 'Cerrar menú' }).length).toBeGreaterThan(0);

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Cerrar menú' })).not.toBeInTheDocument();
  });
});
