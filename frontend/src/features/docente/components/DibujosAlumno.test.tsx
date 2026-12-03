import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DibujosAlumno } from '@/features/docente/components/DibujosAlumno';

const pedir = vi.hoisted(() => vi.fn());
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), pedirConSesion: pedir }));

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DibujosAlumno alumnoId="a1" nombre="Ana" />
    </QueryClientProvider>,
  );

describe('DibujosAlumno', () => {
  beforeEach(() => {
    pedir.mockReset();
  });

  it('muestra cargando', () => {
    pedir.mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
  });

  it('muestra el error con reintento', async () => {
    pedir.mockRejectedValue(new Error('No se pudieron cargar los dibujos del estudiante.'));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('muestra el estado vacío', async () => {
    pedir.mockResolvedValue([]);
    montar();
    expect(await screen.findByText(/aún no ha guardado dibujos/)).toBeInTheDocument();
  });

  it('muestra miniaturas con texto alternativo y las amplía en un modal', async () => {
    pedir.mockResolvedValue([{ id: 'd1', creado: '2026-11-03T15:00:00Z', imagen: 'data:image/png;base64,AAAA' }]);
    montar();
    const img = await screen.findByAltText(/Dibujo de Ana del 3 de noviembre de 2026/);
    expect(img).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    await userEvent.click(screen.getByRole('button', { name: /Ampliar/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByAltText(/Dibujo de Ana/)).toHaveLength(2);
  });

  it('pide de a 12 y con una página llena ofrece «Ver más», que sigue desde el último', async () => {
    const pagina = (desde: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `d${desde + i}`, creado: '2026-11-03T15:00:00Z', imagen: 'data:image/png;base64,AAAA' }));
    pedir.mockImplementation((ruta: string) => Promise.resolve(ruta.includes('antes=d11') ? pagina(12, 2) : pagina(0, 12)));
    montar();
    expect(await screen.findAllByRole('button', { name: /Ampliar/ })).toHaveLength(12);
    expect(pedir.mock.calls[0][0]).toBe('/estudiantes/a1/dibujos?limite=12');

    await userEvent.click(screen.getByRole('button', { name: 'Ver más dibujos' }));
    expect(await screen.findAllByRole('button', { name: /Ampliar/ })).toHaveLength(14);
    expect(screen.queryByRole('button', { name: 'Ver más dibujos' })).not.toBeInTheDocument();
  });
});
