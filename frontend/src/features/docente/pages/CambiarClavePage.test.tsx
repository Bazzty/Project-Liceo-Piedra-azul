import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CambiarClavePage } from '@/features/docente/pages/CambiarClavePage';
import { ROUTES } from '@/app/routes';
import { ErrorDeServidor } from '@/api/servidor';
import { useAuthStore } from '@/shared/store/useAuthStore';

const { cambiarClave } = vi.hoisted(() => ({ cambiarClave: vi.fn() }));
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), cambiarClave }));

const renderPagina = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.profesorCambiarClave]}>
      <Routes>
        <Route path={ROUTES.profesorCambiarClave} element={<CambiarClavePage />} />
        <Route path={ROUTES.profesorPanel} element={<p>Panel docente</p>} />
      </Routes>
    </MemoryRouter>,
  );

const llenar = async (actual: string, nueva: string, repetida: string) => {
  await userEvent.type(screen.getByLabelText('Contraseña actual'), actual);
  await userEvent.type(screen.getByLabelText('Contraseña nueva'), nueva);
  await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), repetida);
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
};

describe('CambiarClavePage', () => {
  beforeEach(() => {
    cambiarClave.mockReset().mockResolvedValue(undefined);
    useAuthStore.setState({
      user: { id: '1', nombre: 'Ana', email: 'a@l.cl', role: 'docente', debeCambiarClave: true, revisaCuentos: false },
      role: 'docente',
    });
  });

  it('exige al menos 10 caracteres', async () => {
    renderPagina();
    await llenar('temporal', 'corta', 'corta');
    expect(screen.getByRole('alert')).toHaveTextContent('al menos 10 caracteres');
    expect(cambiarClave).not.toHaveBeenCalled();
  });

  it('avisa si las contraseñas nuevas no coinciden', async () => {
    renderPagina();
    await llenar('temporal', 'una-clave-larga-1', 'una-clave-larga-2');
    expect(screen.getByRole('alert')).toHaveTextContent('no coinciden');
    expect(cambiarClave).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor y no sale de la pantalla', async () => {
    cambiarClave.mockRejectedValue(new ErrorDeServidor('La contraseña actual no es correcta.', 422));
    renderPagina();
    await llenar('mala', 'una-clave-larga-1', 'una-clave-larga-1');

    expect(await screen.findByRole('alert')).toHaveTextContent('La contraseña actual no es correcta.');
    expect(useAuthStore.getState().user?.debeCambiarClave).toBe(true);
  });

  it('al cambiarla marca la clave como cambiada y va al panel', async () => {
    renderPagina();
    await llenar('temporal', 'una-clave-larga-1', 'una-clave-larga-1');

    expect(await screen.findByText('Panel docente')).toBeInTheDocument();
    expect(cambiarClave).toHaveBeenCalledWith('temporal', 'una-clave-larga-1', 'una-clave-larga-1');
    expect(useAuthStore.getState().user?.debeCambiarClave).toBe(false);
  });
});
