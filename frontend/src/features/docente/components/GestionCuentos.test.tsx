import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { GestionCuentos, TarjetaRevision } from '@/features/docente/components/GestionCuentos';
import { useAuthStore } from '@/shared/store/useAuthStore';
import type { Cuento } from '@/types';

// El panel pregunta con su propio diálogo (confirmar), no con window.confirm: aquí se decide la respuesta.
const confirmar = vi.hoisted(() => vi.fn<(mensaje: string, opciones?: object) => Promise<boolean>>(async () => true));
vi.mock('@/shared/ui/confirmar', () => ({ confirmar, cancelarConfirmaciones: vi.fn() }));

const { subirCuentoLocal } = vi.hoisted(() => ({ subirCuentoLocal: vi.fn() }));
vi.mock('@/api/cuentosServidor', async (original) => ({
  ...(await original<typeof import('@/api/cuentosServidor')>()),
  subirCuentoLocal,
}));

const { actualizarCuento, aprobar, devolver, borrarCuento, reabrirEdicion, lista } = vi.hoisted(() => ({
  actualizarCuento: vi.fn(),
  aprobar: vi.fn(),
  devolver: vi.fn(),
  borrarCuento: vi.fn(),
  reabrirEdicion: vi.fn(),
  lista: { cuentos: [] as Cuento[] },
}));

vi.mock('@/api', () => ({
  actualizarCuento,
  aprobar,
  devolver,
  borrarCuento,
  reabrirEdicion,
  eliminarCuento: vi.fn(),
  guardarCuento: vi.fn(),
  enviarCuento: vi.fn(),
  listarPictogramas: vi.fn(async () => []),
  useCuentos: () => lista.cuentos,
  useCuentosDeNivel: () => [],
  useNiveles: () => [{ id: 'nivel-b', codigo: 'D', nombre: 'Cuentos' }],
}));

const cuento: Cuento = {
  id: 'cuento-1',
  nivelId: 'nivel-b',
  titulo: 'El oso',
  descripcion: '',
  estado: 'en_revision',
  fechaCreacion: '2026-11-03T00:00:00.000Z',
  paginas: [
    {
      numeroPagina: 1,
      textoCompleto: 'El oso lee',
      audioPaginaUrl: '/audio/uno.mp3',
      palabras: [{ texto: 'El' }, { texto: 'oso', pictogramaUrl: '/p/oso.png' }, { texto: 'lee' }],
    },
    { numeroPagina: 2, textoCompleto: 'Mamá sonríe', palabras: [{ texto: 'Mamá' }, { texto: 'sonríe' }] },
  ],
};

const renderTarjeta = (puedeRevisar = true) =>
  render(<TarjetaRevision cuento={cuento} puedeRevisar={puedeRevisar} abierta onAbrir={vi.fn()} />);

const marcarLista = async () => {
  for (const caja of screen.getAllByRole('checkbox')) await userEvent.click(caja);
};

describe('TarjetaRevision', () => {
  beforeEach(() => actualizarCuento.mockReset());

  it('muestra todas las páginas con pictogramas y audio por página', () => {
    const { container } = renderTarjeta();

    expect(screen.getByText('Página 1')).toBeInTheDocument();
    expect(screen.getByText('Página 2')).toBeInTheDocument();
    expect(screen.getByAltText('oso')).toHaveAttribute('src', '/p/oso.png');
    expect(screen.getByText('Mamá sonríe')).toBeInTheDocument();
    expect(container.querySelector('audio')).toHaveAttribute('src', '/audio/uno.mp3');
    expect(screen.getByLabelText('Audio de la página 1')).toBeInTheDocument();
    expect(screen.getByText(/Esta página no tiene audio/)).toBeInTheDocument();
  });

  it('no deja aprobar hasta marcar toda la lista, pero sí devolver', async () => {
    actualizarCuento.mockResolvedValue(undefined);
    renderTarjeta();

    const aprobar = screen.getByRole('button', { name: 'Aprobar' });
    expect(aprobar).toBeDisabled();
    expect(aprobar).toHaveAccessibleDescription(/marca los tres puntos/);
    const cajas = screen.getAllByRole('checkbox');
    await userEvent.click(cajas[0]);
    await userEvent.click(cajas[1]);
    expect(aprobar).toBeDisabled();
    await userEvent.click(cajas[2]);
    expect(aprobar).toBeEnabled();

    await userEvent.click(aprobar);
    await waitFor(() => expect(actualizarCuento).toHaveBeenCalledWith('cuento-1', expect.objectContaining({ estado: 'publicado' })));
  });

  it('devolver no exige la lista y guarda el comentario', async () => {
    actualizarCuento.mockResolvedValue(undefined);
    renderTarjeta();

    await userEvent.type(screen.getByLabelText(/Comentario para la docente/), 'Falta un pictograma');
    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));

    await waitFor(() =>
      expect(actualizarCuento).toHaveBeenCalledWith('cuento-1', expect.objectContaining({ estado: 'borrador', comentarioRevision: 'Falta un pictograma' })),
    );
  });

  it('si falla muestra el error y deja reintentar; un doble clic solo envía una vez', async () => {
    let fallar!: (e: Error) => void;
    actualizarCuento.mockReturnValueOnce(new Promise((_ok, rechazar) => (fallar = rechazar)));
    renderTarjeta();
    await marcarLista();

    await userEvent.dblClick(screen.getByRole('button', { name: 'Aprobar' }));
    expect(actualizarCuento).toHaveBeenCalledTimes(1);
    fallar(new Error('sin base'));

    expect(await screen.findByText('No se pudo aprobar el cuento. Intenta de nuevo.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo aprobar');
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeEnabled();
  });

  it('quien no puede revisar no ve botones de resolver', () => {
    renderTarjeta(false);

    expect(screen.queryByRole('button', { name: 'Aprobar' })).not.toBeInTheDocument();
    expect(screen.getByText(/Solo una docente con permiso de revisión/)).toBeInTheDocument();
  });
});

const sesion = (id: string, revisaCuentos: boolean, role: 'admin' | 'docente' = 'docente') =>
  useAuthStore.setState({ user: { id, nombre: `Usuaria ${id}`, email: `${id}@piedraazul.cl`, role, debeCambiarClave: false, revisaCuentos } });

const delServidor = (extra: Partial<Cuento> = {}): Cuento => ({
  ...cuento,
  id: 'srv-1',
  origen: 'servidor',
  autor: { id: 'ana', nombre: 'Ana' },
  ...extra,
});

const renderGestion = () =>
  render(
    <MemoryRouter initialEntries={['/profesor/cuentos']}>
      <GestionCuentos />
    </MemoryRouter>,
  );

describe('GestionCuentos: cuentos del servidor y revisión', () => {
  beforeEach(() => {
    aprobar.mockReset();
    devolver.mockReset();
    borrarCuento.mockReset();
    reabrirEdicion.mockReset();
    lista.cuentos = [];
  });

  it('la autora, aunque revise, no ve «Aprobar» en su propio cuento en revisión y ve el aviso', () => {
    sesion('ana', true);
    lista.cuentos = [delServidor()];
    renderGestion();

    expect(screen.queryByRole('button', { name: 'Aprobar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();
    expect(screen.getByText('Lo revisa otra docente con permiso de revisión o el admin.')).toBeInTheDocument();
  });

  it('otra docente con permiso de revisión ve «Aprobar» y al pulsarlo se aprueba en el servidor', async () => {
    sesion('bea', true);
    aprobar.mockResolvedValue(undefined);
    lista.cuentos = [delServidor()];
    renderGestion();

    await marcarLista();
    await userEvent.click(screen.getByRole('button', { name: 'Aprobar' }));

    await waitFor(() => expect(aprobar).toHaveBeenCalledWith('srv-1'));
    expect(actualizarCuento).not.toHaveBeenCalled();
  });

  it('devolver usa el servidor y, sin comentario, el texto por defecto', async () => {
    sesion('bea', true);
    devolver.mockResolvedValue(undefined);
    lista.cuentos = [delServidor()];
    renderGestion();

    await userEvent.click(screen.getByRole('button', { name: 'Devolver' }));

    await waitFor(() => expect(devolver).toHaveBeenCalledWith('srv-1', 'Revisar y volver a enviar.'));
  });

  it('muestra el error del servidor con role alert', async () => {
    const { ErrorDeServidor } = await import('@/api/servidor');
    sesion('bea', true);
    aprobar.mockRejectedValue(new ErrorDeServidor('Tu cuenta no puede aprobar el cuento.', 403));
    lista.cuentos = [delServidor()];
    renderGestion();

    await marcarLista();
    await userEvent.click(screen.getByRole('button', { name: 'Aprobar' }));

    const mensaje = await screen.findByText('Tu cuenta no puede aprobar el cuento.');
    expect(mensaje.closest('[role="alert"]')).not.toBeNull();
  });

  it('un cuento sin origen muestra «Incluido en la app» y no se puede eliminar ni editar', () => {
    sesion('ana', false);
    lista.cuentos = [{ ...cuento, id: 'base-1', estado: 'publicado' }];
    renderGestion();

    expect(screen.getByText('Incluido en la app')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
  });

  it('la autora ve «Por Ana», puede eliminar su borrador y volver a editar su cuento publicado', async () => {
    sesion('ana', false);
    confirmar.mockReset().mockResolvedValue(true);
    borrarCuento.mockResolvedValue(undefined);
    reabrirEdicion.mockResolvedValue(undefined);
    lista.cuentos = [
      delServidor({ id: 'srv-b', titulo: 'Borrador mío', estado: 'borrador' }),
      delServidor({ id: 'srv-p', titulo: 'Publicado mío', estado: 'publicado' }),
    ];
    renderGestion();

    expect(screen.getAllByText('Por Ana')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar Borrador mío' }));
    await waitFor(() => expect(borrarCuento).toHaveBeenCalledWith('srv-b'));

    await userEvent.click(screen.getByRole('button', { name: 'Volver a editar Publicado mío' }));
    expect(confirmar).toHaveBeenLastCalledWith('Dejará de verse para los niños hasta que se apruebe de nuevo. ¿Continuar?');
    await waitFor(() => expect(reabrirEdicion).toHaveBeenCalledWith('srv-p'));
  });

  it('una actividad local se puede eliminar o subir al servidor desde este navegador', async () => {
    sesion('ana', false);
    subirCuentoLocal.mockReset().mockResolvedValue({ cuento: {} });
    lista.cuentos = [{ ...cuento, id: 'act-1', estado: 'publicado', origen: 'local' }];
    renderGestion();

    expect(screen.getByRole('button', { name: 'Eliminar El oso' })).toBeInTheDocument();
    expect(screen.queryByText('Incluido en la app')).not.toBeInTheDocument();
    expect(screen.getByText('Solo en este navegador')).toBeInTheDocument();
    expect(screen.getByText(/Hay 1 actividad solo en este navegador/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Subir El oso al servidor' }));

    await waitFor(() => expect(subirCuentoLocal).toHaveBeenCalledWith(expect.objectContaining({ id: 'act-1', origen: 'local' })));
  });

  it('los cuentos viejos del navegador se marcan y se suben todos con un botón', async () => {
    sesion('ana', false);
    subirCuentoLocal.mockReset().mockResolvedValue({ cuento: {} });
    lista.cuentos = [
      { ...cuento, id: 'viejo-1', titulo: 'Uno', estado: 'en_revision' },
      { ...cuento, id: 'viejo-2', titulo: 'Dos', estado: 'borrador' },
    ];
    renderGestion();

    expect(screen.getAllByText('Solo en este navegador')).toHaveLength(2);
    expect(screen.getByText(/Hay 2 cuentos solo en este navegador/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Subir los 2/ }));

    await waitFor(() => expect(subirCuentoLocal).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Se subieron 2 cuentos al servidor.')).toBeInTheDocument();
  });

  it('si un cuento no se puede subir, se avisa y se sigue con los demás', async () => {
    sesion('ana', false);
    subirCuentoLocal.mockReset().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ cuento: {} });
    lista.cuentos = [
      { ...cuento, id: 'viejo-1', titulo: 'Uno', estado: 'borrador' },
      { ...cuento, id: 'viejo-2', titulo: 'Dos', estado: 'borrador' },
    ];
    renderGestion();

    await userEvent.click(screen.getByRole('button', { name: /Subir los 2/ }));

    expect(await screen.findByText('Se subió 1 cuento al servidor.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('no se pudo subir');
  });
});

describe('GestionCuentos: palabras desde la ficha del estudiante', () => {
  it('abre «Crear con IA» con las palabras cargadas', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/profesor/cuentos', state: { palabrasParaCuento: ['casa', 'perro'] } }]}>
        <GestionCuentos />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Palabras para practicar (opcional)')).toHaveValue('casa, perro');
  });

  it('limpia las palabras del historial tras leerlas, sin cerrar el formulario', () => {
    const Estado = () => <output data-testid="estado">{JSON.stringify(useLocation().state)}</output>;
    render(
      <MemoryRouter initialEntries={[{ pathname: '/profesor/cuentos', state: { palabrasParaCuento: ['casa', 'perro'] } }]}>
        <GestionCuentos />
        <Estado />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('estado')).toHaveTextContent('null');
    expect(screen.getByLabelText('Palabras para practicar (opcional)')).toHaveValue('casa, perro');
  });

  it('sin palabras muestra la lista de cuentos y no el formulario', () => {
    render(
      <MemoryRouter initialEntries={['/profesor/cuentos']}>
        <GestionCuentos />
      </MemoryRouter>,
    );

    expect(screen.queryByLabelText('Palabras para practicar (opcional)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nuevo cuento/ })).toBeInTheDocument();
  });
});

describe('GestionCuentos: búsqueda y filtros', () => {
  const animales = { id: 't-animales', nombre: 'Animales' };
  const familia = { id: 't-familia', nombre: 'Familia' };
  const palabra = (texto: string) => ({ texto });
  const conTexto = (frase: string) => [{ numeroPagina: 1, textoCompleto: frase, palabras: frase.split(' ').map(palabra) }];

  const titulosEnLaTabla = () =>
    within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((fila) => within(fila).getAllByRole('cell')[0].querySelector('p')?.textContent);

  beforeEach(() => {
    sesion('ana', true);
    lista.cuentos = [
      delServidor({ id: 's1', titulo: 'El gato Misi', estado: 'publicado', temas: [animales], paginas: conTexto('Misi come pescado') }),
      delServidor({ id: 's2', titulo: 'Mamá y yo', estado: 'borrador', temas: [familia], autor: { id: 'bea', nombre: 'Béa Núñez' }, paginas: conTexto('Mamá sonríe') }),
      delServidor({ id: 's3', titulo: 'Animales de la granja', estado: 'en_revision', tipo: 'actividad', temas: [animales], autor: { id: 'bea', nombre: 'Béa Núñez' }, paginas: conTexto('vaca') }),
    ];
  });

  it('busca por título sin importar mayúsculas ni tildes', async () => {
    renderGestion();
    expect(titulosEnLaTabla()).toHaveLength(3);

    await userEvent.type(screen.getByLabelText('Buscar cuentos y actividades'), 'MAMA');

    expect(titulosEnLaTabla()).toEqual(['Mamá y yo']);
  });

  it('busca por nombre de la autora y por el texto de las páginas', async () => {
    renderGestion();
    const caja = screen.getByLabelText('Buscar cuentos y actividades');

    await userEvent.type(caja, 'bea nunez');
    expect(titulosEnLaTabla()).toHaveLength(2);

    await userEvent.clear(caja);
    await userEvent.type(caja, 'pescado');
    expect(titulosEnLaTabla()).toEqual(['El gato Misi']);
  });

  it('filtra por tema y por tipo, y los combina con el estado', async () => {
    renderGestion();

    await userEvent.selectOptions(screen.getByLabelText('Tema'), 'Animales');
    // Primero lo que espera revisión, luego lo validado
    expect(titulosEnLaTabla()).toEqual(['Animales de la granja', 'El gato Misi']);

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'actividad');
    expect(titulosEnLaTabla()).toEqual(['Animales de la granja']);

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'todos');
    await userEvent.click(screen.getByRole('tab', { name: /^Validado/ }));
    expect(titulosEnLaTabla()).toEqual(['El gato Misi']);
    // Las cuentas de cada estado respetan la búsqueda
    expect(screen.getByRole('tab', { name: /^Todos · 2/ })).toBeInTheDocument();
  });

  it('avisa cuando nada coincide', async () => {
    renderGestion();

    await userEvent.type(screen.getByLabelText('Buscar cuentos y actividades'), 'zzzz');

    expect(screen.getByText('Ningún cuento ni actividad coincide con la búsqueda.')).toBeInTheDocument();
  });

  it('la misma búsqueda filtra la bandeja de revisión', async () => {
    renderGestion();
    expect(screen.getByRole('region', { name: 'Bandeja de revisión' })).toHaveTextContent('Animales de la granja');

    await userEvent.type(screen.getByLabelText('Buscar cuentos y actividades'), 'gato');

    const bandeja = screen.getByRole('region', { name: 'Bandeja de revisión' });
    expect(bandeja).not.toHaveTextContent('Animales de la granja');
    expect(bandeja).toHaveTextContent('Ningún cuento en revisión coincide con la búsqueda.');
  });
});
