import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PausasAlumno } from '@/features/docente/components/PausasAlumno';

const pedir = vi.hoisted(() => vi.fn());
const listar = vi.hoisted(() => vi.fn());
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), pedirConSesion: pedir, listarEstudiantes: listar }));

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PausasAlumno alumnoId="a1" nombre="Ana" />
    </QueryClientProvider>,
  );

describe('PausasAlumno', () => {
  beforeEach(() => {
    pedir.mockReset();
    listar.mockReset().mockResolvedValue([{ id: 'a1', pausas: { tienda: null, juegos: null } }]);
  });
  afterEach(() => vi.useRealTimers());

  it('muestra cargando y luego sin pausa, con la explicación', async () => {
    montar();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
    expect(await screen.findAllByText('Sin pausa.')).toHaveLength(2);
    expect(screen.getByText(/no pierde nada de lo que ganó/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quitar pausa/ })).not.toBeInTheDocument();
  });

  it('muestra el error con reintento', async () => {
    listar.mockRejectedValue(new Error('No hay conexión con el servidor.'));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('muestra hasta qué hora está pausada la tienda y permite quitar la pausa', async () => {
    const hasta = new Date(Date.now() + 3 * 3600_000);
    listar.mockResolvedValue([{ id: 'a1', pausas: { tienda: hasta.toISOString(), juegos: null } }]);
    pedir.mockResolvedValue({ tienda: null, juegos: null });
    montar();
    expect(await screen.findByText(/En pausa hasta/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar pausa de Tienda del osito' }));
    expect(pedir).toHaveBeenCalledWith('/estudiantes/a1/pausas', { tienda: null }, expect.anything(), expect.anything(), undefined, 'PUT');
    expect(await screen.findAllByText('Sin pausa.')).toHaveLength(2);
  });

  it('pausar juegos 15 minutos envía solo esa sección', async () => {
    pedir.mockResolvedValue({ tienda: null, juegos: new Date(Date.now() + 15 * 60_000).toISOString() });
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Pausar Juegos 15 minutos' }));
    expect(pedir.mock.calls[0][1]).toEqual({ juegos: 15 });
    expect(await screen.findByText(/En pausa hasta/)).toBeInTheDocument();
  });

  it('"Resto del día" envía los minutos hasta las 23:59 locales', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 2, 20, 0, 0));
    pedir.mockResolvedValue({ tienda: null, juegos: null });
    montar();
    await vi.waitFor(() => expect(screen.getAllByText('Sin pausa.')).toHaveLength(2));
    screen.getByRole('button', { name: 'Pausar Tienda del osito el resto del día' }).click();
    await vi.waitFor(() => expect(pedir).toHaveBeenCalled());
    expect(pedir.mock.calls[0][1]).toEqual({ tienda: 239 });
  });

  it('muestra el error al guardar con role=alert', async () => {
    pedir.mockRejectedValue(new Error('Tu cuenta no puede pausar secciones: es solo para docentes.'));
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Pausar Tienda del osito 30 minutos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('solo para docentes');
  });
});
