import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrearActividad } from '@/features/docente/components/CrearActividad';
import type { Cuento } from '@/types';

const api = vi.hoisted(() => ({ crearCuento: vi.fn(), actualizarCuento: vi.fn(), resolver: vi.fn() }));

vi.mock('@/api', () => ({
  crearCuento: api.crearCuento,
  actualizarCuento: api.actualizarCuento,
  useNiveles: () => [{ id: 'nivel-c', codigo: 'C', nombre: 'Inicial' }],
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
    await u.click(screen.getByRole('button', { name: 'Guardar actividad' }));
    await waitFor(() => expect(api.crearCuento).toHaveBeenCalledTimes(1));
    const guardado = api.crearCuento.mock.calls[0][0] as Cuento;
    expect(guardado.paginas.map((p) => [p.textoCompleto, p.palabras[0].pictogramaUrl])).toContainEqual(['gato', '/nuevo.png']);
    expect(guardado.origen).toBe('local');
  });

  it('un doble clic en guardar no duplica la actividad, y si falla lo dice', async () => {
    let terminar: () => void = () => undefined;
    api.crearCuento.mockImplementationOnce(() => new Promise<void>((r) => (terminar = r)));
    const u = await abrirYBuscar('vaca,gallina,caballo,oveja');
    await screen.findByRole('img', { name: 'oveja' });
    const guardar = screen.getByRole('button', { name: 'Guardar actividad' });
    await u.dblClick(guardar);
    expect(api.crearCuento).toHaveBeenCalledTimes(1);
    expect(guardar).toBeDisabled();
    terminar();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('no se puede asignar'));
  });

  it('si no se puede guardar la actividad, muestra el error y deja volver a intentarlo', async () => {
    api.crearCuento.mockRejectedValueOnce(new Error('disco lleno'));
    const u = await abrirYBuscar('vaca,gallina,caballo,oveja');
    await screen.findByRole('img', { name: 'oveja' });
    await u.click(screen.getByRole('button', { name: 'Guardar actividad' }));
    expect(await screen.findByText('No se pudo guardar la actividad. Intenta de nuevo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar actividad' })).toBeEnabled();
  });

  it('quitar un dibujo deja la palabra fuera con aviso', async () => {
    const u = await abrirYBuscar('vaca,gallina,caballo,oveja');
    await screen.findByRole('img', { name: 'oveja' });
    await u.click(screen.getByRole('button', { name: 'Cambiar dibujo de oveja' }));
    await u.click(screen.getByRole('button', { name: 'Quitar dibujo' }));
    expect(screen.getByText(/1 palabra quedará fuera/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Guardar actividad' }));
    const guardado = api.crearCuento.mock.calls[0][0] as Cuento;
    expect(guardado.paginas.map((p) => p.textoCompleto)).toEqual(['vaca', 'gallina', 'caballo']);
  });

  it('con menos de 3 palabras con dibujo no se puede guardar y explica por qué', async () => {
    await abrirYBuscar('vaca,gallina,gato');
    const boton = await screen.findByRole('button', { name: 'Guardar actividad' });
    expect(boton).toBeDisabled();
    expect(screen.getByText(/al menos 3 palabras con dibujo \(ahora hay 2\)/)).toBeInTheDocument();
  });

  it('editar cambia un dibujo y actualiza el mismo id sin duplicar', async () => {
    const cuento: Cuento = {
      id: 'actividad-propia-abc',
      nivelId: 'nivel-c',
      titulo: 'Granja',
      descripcion: 'Actividad creada por la docente',
      estado: 'publicado',
      origen: 'local',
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
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.actualizarCuento).toHaveBeenCalledTimes(1));
    expect(api.crearCuento).not.toHaveBeenCalled();
    const [id, cambios] = api.actualizarCuento.mock.calls[0] as [string, Partial<Cuento>];
    expect(id).toBe('actividad-propia-abc');
    expect(cambios.paginas?.[0].palabras[0].pictogramaUrl).toBe('/nuevo.png');
    expect(cambios.paginas).toHaveLength(3);
    expect(api.resolver).not.toHaveBeenCalled();
    expect(alCerrar).toHaveBeenCalled();
  });
});
