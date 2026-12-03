import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConductaAlumno } from '@/features/docente/components/ConductaAlumno';

const pedir = vi.hoisted(() => vi.fn());
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), pedirConSesion: pedir }));

const registro = (extra = {}) => ({ id: 'c1', ocurrido_at: '2026-11-03T15:00:00Z', que_paso: 'Se levantó varias veces', que_ayudo: 'Una pausa corta', autor: 'Profe Marta', propio: true, ...extra });

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ConductaAlumno alumnoId="a1" nombre="Ana" />
    </QueryClientProvider>,
  );

describe('ConductaAlumno', () => {
  beforeEach(() => {
    pedir.mockReset();
  });

  it('muestra el aviso de privacidad, cargando y el estado vacío', async () => {
    pedir.mockResolvedValue([]);
    montar();
    expect(screen.getByText('Solo lo ve el personal del liceo. Escribe hechos, sin datos de salud ni diagnósticos.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
    expect(await screen.findByText(/Aún no hay registros de Ana/)).toBeInTheDocument();
  });

  it('muestra el error con reintento', async () => {
    pedir.mockRejectedValue(new Error('No hay conexión con el servidor.'));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('lista los registros con autora y borrar solo en los propios', async () => {
    pedir.mockResolvedValue([registro(), registro({ id: 'c2', propio: false, autor: 'Profe Luis', que_ayudo: null })]);
    montar();
    expect(await screen.findAllByText(/Se levantó varias veces/)).toHaveLength(2);
    expect(screen.getByText(/Profe Marta/)).toBeInTheDocument();
    expect(screen.getByText(/Una pausa corta/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Borrar registro/ })).toHaveLength(1);
  });

  it('guarda un registro con campos etiquetados, contadores y recarga la lista', async () => {
    pedir.mockResolvedValueOnce([]).mockResolvedValueOnce(registro()).mockResolvedValueOnce([registro()]);
    montar();
    await screen.findByText(/Aún no hay registros/);
    const paso = screen.getByLabelText('¿Qué pasó?');
    expect(screen.getByRole('button', { name: 'Guardar registro' })).toBeDisabled();
    await userEvent.type(paso, 'Gritó en clase');
    expect(screen.getByText('14 / 1000')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('¿Qué ayudó? (opcional)'), 'Un abrazo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar registro' }));
    expect(await screen.findByText('Se levantó varias veces')).toBeInTheDocument();
    const [ruta, cuerpo, , , , metodo] = pedir.mock.calls[1];
    expect(ruta).toBe('/estudiantes/a1/conducta');
    expect(metodo).toBeUndefined();
    expect(cuerpo).toMatchObject({ que_paso: 'Gritó en clase', que_ayudo: 'Un abrazo' });
    expect(typeof cuerpo.ocurrido_at).toBe('string');
  });

  it('muestra el mensaje 422 del servidor', async () => {
    pedir.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('El campo que paso debe tener al menos 3 caracteres.'));
    montar();
    await screen.findByText(/Aún no hay registros/);
    await userEvent.type(screen.getByLabelText('¿Qué pasó?'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar registro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 3 caracteres');
  });

  it('borrar pide confirmación y luego llama a DELETE', async () => {
    pedir.mockResolvedValueOnce([registro()]).mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Borrar registro/ }));
    expect(pedir).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar borrar registro' }));
    expect(pedir.mock.calls[1][0]).toBe('/conducta/c1');
    expect(pedir.mock.calls[1][5]).toBe('DELETE');
    expect(await screen.findByText(/Aún no hay registros/)).toBeInTheDocument();
  });

  it('cancelar la confirmación no borra', async () => {
    pedir.mockResolvedValue([registro()]);
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Borrar registro/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /^Borrar registro/ })).toBeInTheDocument();
  });
});
