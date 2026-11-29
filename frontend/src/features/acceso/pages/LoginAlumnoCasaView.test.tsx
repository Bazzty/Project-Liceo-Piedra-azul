import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginAlumnoCasaView } from '@/features/acceso/pages/LoginAlumnoCasaView';
import { useTarjetasStore } from '@/features/acceso/useTarjetasStore';

vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => vi.fn() }));
vi.mock('@/api', () => ({
  obtenerAlumno: vi.fn(async (id: string) => ({
    id,
    nombre: 'Sofía',
    apellido: '',
    temaId: 'suave',
    fechaCreacion: '',
  })),
}));

const renderVista = () =>
  render(
    <MemoryRouter>
      <LoginAlumnoCasaView />
    </MemoryRouter>,
  );

const tocar = async (codigo: string) => {
  for (const d of codigo) await userEvent.click(screen.getByRole('button', { name: d }));
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
};

describe('LoginAlumnoCasaView', () => {
  beforeEach(() => {
    localStorage.clear();
    // Sin DATOS_DEMO el store parte vacío: el test crea su propia tarjeta
    useTarjetasStore.setState({ tarjetas: [{ codigo: '13579', alumnoId: 'alumno-prueba' }] });
  });
  afterEach(() => vi.useRealTimers());

  it('un código correcto saluda al niño', async () => {
    renderVista();
    await tocar('13579');
    expect(await screen.findByText('¡Hola, Sofía!')).toBeInTheDocument();
  });

  it('sin modo demo no ofrece tarjetas de ejemplo ni el aviso de datos ficticios', () => {
    renderVista();
    expect(screen.queryByText(/Probar con una tarjeta de ejemplo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Datos ficticios/)).not.toBeInTheDocument();
  });

  it('un código incorrecto muestra el mensaje para intentar otra vez', async () => {
    renderVista();
    await tocar('11111');
    expect(await screen.findByText('Ese número no está. Intentemos otra vez.')).toBeInTheDocument();
  });

  it('tras 5 errores hace una pausa y sigue en pausa al volver a montar la vista', async () => {
    const { unmount } = renderVista();
    for (let i = 0; i < 5; i++) await tocar('11111');
    expect(await screen.findByText(/Podrás intentar de nuevo en/)).toBeInTheDocument();

    unmount();
    renderVista();
    expect(screen.getByText(/Podrás intentar de nuevo en/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled();
  });

  it('cuando termina la pausa se puede intentar de nuevo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderVista();
    for (let i = 0; i < 5; i++) await tocar('11111');
    expect(await screen.findByText(/Podrás intentar de nuevo en/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(31_000);
    });
    expect(screen.queryByText(/Podrás intentar de nuevo en/)).not.toBeInTheDocument();
  });
});
