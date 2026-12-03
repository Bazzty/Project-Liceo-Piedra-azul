import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReconocimientosAlumno } from '@/features/docente/components/ReconocimientosAlumno';

const pedir = vi.hoisted(() => vi.fn());
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), pedirConSesion: pedir }));

const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const item = (extra = {}) => ({ id: 'r1', monedas: 2, motivo: 'Ayudó a un compañero', creado: hace(2), autor: 'Profe Marta', propio: true, ...extra });

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReconocimientosAlumno alumnoId="a1" nombre="Ana" />
    </QueryClientProvider>,
  );

describe('ReconocimientosAlumno', () => {
  beforeEach(() => {
    pedir.mockReset();
  });

  it('muestra cargando y el estado vacío', async () => {
    pedir.mockResolvedValue([]);
    montar();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
    expect(await screen.findByText(/Aún no hay reconocimientos/)).toBeInTheDocument();
  });

  it('muestra el error con reintento', async () => {
    pedir.mockRejectedValue(new Error('No hay conexión con el servidor.'));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
  });

  it('cuenta las monedas dadas hoy y solo deja deshacer los propios recientes', async () => {
    pedir.mockResolvedValue([item(), item({ id: 'r2', monedas: 3, creado: hace(30) }), item({ id: 'r3', propio: false, creado: hace(1) })]);
    montar();
    expect(await screen.findByText('Hoy se dieron 7 de 10 monedas.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Deshacer/ })).toHaveLength(1);
  });

  it('da monedas con motivo y recarga la lista', async () => {
    pedir.mockResolvedValueOnce([]).mockResolvedValueOnce(item({ monedas: 3 })).mockResolvedValueOnce([item({ monedas: 3 })]);
    montar();
    await screen.findByText(/Aún no hay reconocimientos/);
    const dar = screen.getByRole('button', { name: 'Dar reconocimiento' });
    expect(dar).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: '3 monedas' }));
    await userEvent.type(screen.getByLabelText('Motivo (opcional)'), 'Ayudó');
    expect(screen.getByText('5 / 120')).toBeInTheDocument();
    await userEvent.click(dar);
    expect(await screen.findByText('Hoy se dieron 3 de 10 monedas.')).toBeInTheDocument();
    expect(pedir.mock.calls[1][0]).toBe('/estudiantes/a1/reconocimientos');
    expect(pedir.mock.calls[1][1]).toEqual({ monedas: 3, motivo: 'Ayudó' });
  });

  it('muestra el mensaje 422 del servidor', async () => {
    pedir.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Ya se dieron las 10 monedas de hoy.'));
    montar();
    await screen.findByText(/Aún no hay reconocimientos/);
    await userEvent.click(screen.getByRole('radio', { name: '5 monedas' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dar reconocimiento' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya se dieron las 10 monedas de hoy.');
  });

  it('Deshacer llama a DELETE y recarga', async () => {
    pedir.mockResolvedValueOnce([item()]).mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Deshacer/ }));
    expect(pedir.mock.calls[1][0]).toBe('/reconocimientos/r1');
    expect(pedir.mock.calls[1][5]).toBe('DELETE');
    expect(await screen.findByText(/Aún no hay reconocimientos/)).toBeInTheDocument();
  });

  it('muestra el error si ya pasaron más de 10 minutos', async () => {
    pedir.mockResolvedValueOnce([item()]).mockRejectedValueOnce(new Error('Pasaron más de 10 minutos: ya no se puede deshacer.'));
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Deshacer/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pasaron más de 10 minutos');
  });
});
