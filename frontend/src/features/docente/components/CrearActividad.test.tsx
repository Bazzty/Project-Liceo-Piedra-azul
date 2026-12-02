import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrearActividad } from '@/features/docente/components/CrearActividad';
import type { DatosDeCuento } from '@/api/cuentosServidor';
import { ErrorDeServidor } from '@/api/servidor';
import type { Cuento } from '@/types';

const api = vi.hoisted(() => ({ guardarCuento: vi.fn(), enviarCuento: vi.fn(), resolver: vi.fn() }));

vi.mock('@/api', () => ({
  guardarCuento: api.guardarCuento,
  enviarCuento: api.enviarCuento,
  useNiveles: () => [{ id: 'nivel-c', codigo: 'C', nombre: 'Inicial' }],
}));
vi.mock('@/api/temas', async (original) => ({
  ...(await original<typeof import('@/api/temas')>()),
  useTemas: () => [
    { id: 'tema-animales', nombre: 'Animales' },
    { id: 'tema-comida', nombre: 'Comida' },
  ],
}));
vi.mock('@/features/docente/components/resolverImagenes', () => ({ resolverImagenes: api.resolver }));
vi.mock('@/features/tablero/editor/SelectorPictograma', () => ({
  SelectorPictograma: ({ consulta, alElegir }: { consulta: string; alElegir: (p: unknown) => void }) => (
    <button type="button" onClick={() => alElegir({ palabra: consulta, categoria: 'propias', imagenUrl: '/nuevo.png', esFotoReal: true })}>
      Elegir dibujo nuevo
    </button>
  ),
}));

const resultado = (m: Record<string, string | undefined>) => new Map(Object.entries(m));

beforeEach(() => {
  vi.clearAllMocks();
  api.guardarCuento.mockResolvedValue({ id: 'srv-1' });
  api.enviarCuento.mockResolvedValue({ id: 'srv-1' });
  api.resolver.mockImplementation(async (palabras: string[]) => resultado(Object.fromEntries(palabras.map((p) => [p, p === 'gato' ? undefined : `/${p}.png`]))));
});

const abrirYBuscar = async (palabras: string) => {
  const u = userEvent.setup();
  render(<CrearActividad alCrear={vi.fn()} />);
  await u.click(screen.getByRole('button', { name: /nueva actividad/i }));
  await u.type(screen.getByLabelText('Nombre de la actividad'), 'Granja');
  await u.type(screen.getByLabelText(/^Palabras/), palabras);
  await u.click(screen.getByRole('button', { name: /buscar dibujos/i }));
  return u;
};

describe('CrearActividad', () => {
  it('una palabra sin dibujo se resuelve desde el panel y entra en el cuento guardado', async () => {
    const u = await abrirYBuscar('vaca,gallina,caballo,gato');
    expect(await screen.findByText(/1 palabra quedará fuera/)).toBeInTheDocument();
    expect(screen.getByText('Toca para buscar o subir un dibujo')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Cambiar dibujo de gato' }));
    await u.click(screen.getByRole('button', { name: 'Elegir dibujo nuevo' }));
    expect(screen.getByRole('img', { name: 'gato' })).toHaveAttribute('src', '/nuevo.png');
    await u.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(api.guardarCuento).toHaveBeenCalledTimes(1));
    const [guardado, id] = api.guardarCuento.mock.calls[0] as [DatosDeCuento, string | undefined];
    expect(guardado.paginas.map((p) => [p.textoCompleto, p.palabras[0].pictogramaUrl])).toContainEqual(['gato', '/nuevo.png']);
    // Va al servidor como actividad nueva y en borrador: no se envía a revisión sola
    expect(guardado.tipo).toBe('actividad');
    expect(id).toBeUndefined();
    expect(api.enviarCuento).not.toHaveBeenCalled();
  });

  it('«Enviar a revisión» guarda en el servidor y luego la envía, con los temas elegidos', async () => {
    const alCrear = vi.fn();
    const u = userEvent.setup();
    render(<CrearActividad alCrear={alCrear} />);
    await u.click(screen.getByRole('button', { name: /nueva actividad/i }));
    await u.type(screen.getByLabelText('Nombre de la actividad'), 'Granja');
    await u.type(screen.getByLabelText(/^Palabras/), 'vaca,gallina,caballo');
    await u.click(screen.getByRole('checkbox', { name: 'Animales' }));
    await u.click(screen.getByRole('button', { name: /buscar dibujos/i }));
    await screen.findByRole('img', { name: 'caballo' });

    await u.click(screen.getByRole('button', { name: 'Enviar a revisión' }));

    await waitFor(() => expect(api.enviarCuento).toHaveBeenCalledWith('srv-1'));
    expect(api.guardarCuento).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Granja', tipo: 'actividad', temaIds: ['tema-animales'] }), undefined);
    expect(api.guardarCuento.mock.invocationCallOrder[0]).toBeLessThan(api.enviarCuento.mock.invocationCallOrder[0]);
    expect(alCrear).toHaveBeenCalledWith('srv-1');
    expect(screen.getByRole('status')).toHaveTextContent('se envió a revisión');
  });

  it('si falla el envío, el reintento edita la misma actividad del servidor en vez de crear otra', async () => {
    api.enviarCuento.mockRejectedValueOnce(new ErrorDeServidor('No se pudo enviar el cuento a revisión.', 500));
    const u = await abrirYBuscar('vaca,gallina,caballo');
    await screen.findByRole('img', { name: 'caballo' });

    await u.click(screen.getByRole('button', { name: 'Enviar a revisión' }));
    expect(await screen.findByText(/No se pudo enviar el cuento a revisión\. Tu actividad sigue aquí/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Enviar a revisión' }));

    await waitFor(() => expect(api.enviarCuento).toHaveBeenCalledTimes(2));
    expect(api.guardarCuento).toHaveBeenLastCalledWith(expect.anything(), 'srv-1');
  });

  it('un doble clic en guardar no duplica la actividad, y si falla lo dice', async () => {
    let terminar: () => void = () => undefined;
    api.guardarCuento.mockImplementationOnce(() => new Promise<unknown>((r) => (terminar = () => r({ id: 'srv-1' }))));
    const u = await abrirYBuscar('vaca,gallina,caballo,oveja');
    await screen.findByRole('img', { name: 'oveja' });
    const guardar = screen.getByRole('button', { name: 'Guardar borrador' });
    await u.dblClick(guardar);
    expect(api.guardarCuento).toHaveBeenCalledTimes(1);
    expect(guardar).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
    terminar();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('se guardó como borrador'));
  });

  it('si no se puede guardar la actividad, muestra el error y deja volver a intentarlo', async () => {
    api.guardarCuento.mockRejectedValueOnce(new Error('sin red'));
    const u = await abrirYBuscar('vaca,gallina,caballo,oveja');
    await screen.findByRole('img', { name: 'oveja' });
    await u.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText(/No se pudo guardar la actividad\. Tu actividad sigue aquí/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeEnabled();
  });

  it('quitar un dibujo deja la palabra fuera con aviso', async () => {
    const u = await abrirYBuscar('vaca,gallina,caballo,oveja');
    await screen.findByRole('img', { name: 'oveja' });
    await u.click(screen.getByRole('button', { name: 'Cambiar dibujo de oveja' }));
    await u.click(screen.getByRole('button', { name: 'Quitar dibujo' }));
    expect(screen.getByText(/1 palabra quedará fuera/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(api.guardarCuento).toHaveBeenCalled());
    const guardado = api.guardarCuento.mock.calls[0][0] as DatosDeCuento;
    expect(guardado.paginas.map((p) => p.textoCompleto)).toEqual(['vaca', 'gallina', 'caballo']);
  });

  it('con menos de 3 palabras con dibujo no se puede guardar y explica por qué', async () => {
    await abrirYBuscar('vaca,gallina,gato');
    const boton = await screen.findByRole('button', { name: 'Guardar borrador' });
    expect(boton).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
    expect(screen.getByText(/al menos 3 palabras con dibujo \(ahora hay 2\)/)).toBeInTheDocument();
  });

  it('editar un borrador del servidor cambia un dibujo y actualiza el mismo id sin duplicar', async () => {
    const cuento: Cuento = {
      id: 'srv-abc',
      nivelId: 'nivel-c',
      titulo: 'Granja',
      descripcion: 'Actividad creada por la docente',
      estado: 'borrador',
      origen: 'servidor',
      tipo: 'actividad',
      temas: [{ id: 'tema-comida', nombre: 'Comida' }],
      fechaCreacion: '2026-01-01T00:00:00.000Z',
      paginas: ['vaca', 'gallina', 'caballo'].map((p, i) => ({ numeroPagina: i + 1, textoCompleto: p, palabras: [{ texto: p, pictogramaUrl: `/${p}.png` }] })),
    };
    const alCerrar = vi.fn();
    const u = userEvent.setup();
    render(<CrearActividad cuento={cuento} alCrear={vi.fn()} alCerrar={alCerrar} />);
    expect(screen.getByLabelText('Nombre de la actividad')).toHaveValue('Granja');
    const lista = screen.getByRole('list', { name: 'Vista previa' });
    expect(within(lista).getByRole('img', { name: 'vaca' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Cambiar dibujo de vaca' }));
    await u.click(screen.getByRole('button', { name: 'Elegir dibujo nuevo' }));
    expect(screen.getByRole('checkbox', { name: 'Comida' })).toBeChecked();
    await u.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(api.guardarCuento).toHaveBeenCalledTimes(1));
    const [cambios, id] = api.guardarCuento.mock.calls[0] as [DatosDeCuento, string];
    expect(id).toBe('srv-abc');
    expect(cambios.temaIds).toEqual(['tema-comida']);
    expect(cambios.paginas[0].palabras[0].pictogramaUrl).toBe('/nuevo.png');
    expect(cambios.paginas).toHaveLength(3);
    expect(api.resolver).not.toHaveBeenCalled();
    expect(alCerrar).toHaveBeenCalled();
  });
});
