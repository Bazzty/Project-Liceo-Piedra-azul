import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TareaDelServidor } from '@/api/docenteServidor';
import { ActividadesPanel } from '@/features/docente/components/ActividadesPanel';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAuthStore } from '@/shared/store/useAuthStore';

// El panel pregunta con su propio diálogo (confirmar), no con window.confirm: aquí se decide la respuesta.
const confirmar = vi.hoisted(() => vi.fn<(mensaje: string, opciones?: object) => Promise<boolean>>(async () => true));
vi.mock('@/shared/ui/confirmar', () => ({ confirmar, cancelarConfirmaciones: vi.fn() }));

const servidor = vi.hoisted(() => ({
  tareas: { data: [] as unknown[], isPending: false, error: null as Error | null, refetch: vi.fn() },
  crear: vi.fn(),
  borrar: vi.fn(),
  plan: { propuestas: null as unknown[] | null, error: null as string | null, reintentar: vi.fn() },
  cuentos: [] as unknown[],
}));

vi.mock('@/api', () => ({
  useAlumnos: () => [
    { id: 'e1', nombre: 'Ana', apellido: 'P' },
    { id: 'e2', nombre: 'Beto', apellido: 'S' },
  ],
  useCuentos: () => servidor.cuentos,
  useNiveles: () => [{ id: 'nivel-a', codigo: 'A' }],
}));
vi.mock('@/api/docenteServidor', () => ({
  mensajeDeError: (e: unknown, respaldo: string) => (e instanceof Error ? e.message : respaldo),
  useTareasDelCurso: () => servidor.tareas,
  useCrearTarea: () => ({ mutateAsync: servidor.crear, isPending: false }),
  useBorrarTarea: () => ({ mutateAsync: servidor.borrar, isPending: false }),
  useActividadDeEstudiante: () => ({ data: undefined }),
}));
vi.mock('@/features/docente/components/useActividadesDelCurso', () => ({
  useActividadesDelCurso: () => ({ porEstudiante: new Map(), cargando: false, error: null }),
  useDesdeDeActividad: () => '2026-10-01',
}));
vi.mock('@/features/docente/components/usePlanSemanal', () => ({ usePlanSemanal: () => servidor.plan }));
vi.mock('@/features/docente/components/CrearActividad', () => ({ CrearActividad: () => null }));

const tarea = (extra: Partial<TareaDelServidor> = {}): TareaDelServidor => ({
  id: 't1',
  curso_id: 'c1',
  cuento: 'vocal-a',
  titulo: 'La vocal A',
  para_todo_el_curso: true,
  limite: '2026-12-10',
  nota: 'Refuerzo de vocales',
  creada_at: '2026-12-01T10:00:00Z',
  estudiantes: [
    { id: 'e1', estado: 'hecha' },
    { id: 'e2', estado: 'atrasada' },
  ],
  ...extra,
});

const abrir = () =>
  render(
    <MemoryRouter>
      <ActividadesPanel />
    </MemoryRouter>,
  );

describe('ActividadesPanel con las tareas del servidor', () => {
  beforeEach(() => {
    useCursoStore.setState({ cursoId: 'c1', cursos: [], cargado: true });
    servidor.tareas = { data: [], isPending: false, error: null, refetch: vi.fn() };
    servidor.plan = { propuestas: null, error: null, reintentar: vi.fn() };
    servidor.cuentos = [
      { id: 'vocal-a', nivelId: 'nivel-a', titulo: 'La vocal A', estado: 'publicado', paginas: [] },
      { id: 'sapo', nivelId: 'nivel-a', titulo: 'El sapo', estado: 'publicado', paginas: [] },
    ];
    servidor.crear.mockReset().mockResolvedValue({});
    servidor.borrar.mockReset().mockResolvedValue(undefined);
    confirmar.mockReset().mockResolvedValue(true);
  });

  it('no ofrece para asignar lo que no está publicado en el servidor, y las actividades locales explican cómo subirlas', () => {
    servidor.cuentos = [
      { id: 'actividad-propia-1', origen: 'local', tipo: 'actividad', nivelId: 'nivel-a', titulo: 'Mi actividad', estado: 'publicado', paginas: [] },
      { id: 'srv-b', origen: 'servidor', tipo: 'actividad', nivelId: 'nivel-a', titulo: 'Borrador mío', estado: 'borrador', autor: { id: 'u-1', nombre: 'Ana' }, paginas: [] },
      { id: 'sapo', nivelId: 'nivel-a', titulo: 'El sapo', estado: 'publicado', paginas: [] },
    ];
    useAuthStore.setState({ user: { id: 'u-1', nombre: 'Ana', email: 'ana@piedraazul.cl', role: 'docente', debeCambiarClave: false, revisaCuentos: false } });
    abrir();

    const opciones = within(screen.getByLabelText('Cuento y juegos')).getAllByRole('option');
    expect(opciones).toHaveLength(1);
    expect(opciones[0]).toHaveTextContent('El sapo');
    const propias = screen.getByRole('region', { name: 'Mis actividades propias' });
    expect(propias).toHaveTextContent('Solo en este equipo: súbela desde «Cuentos»');
    expect(propias).toHaveTextContent('Borrador mío');
    expect(within(propias).getByRole('button', { name: 'Editar Borrador mío' })).toBeInTheDocument();
    expect(within(propias).queryByRole('button', { name: 'Editar Mi actividad' })).not.toBeInTheDocument();
  });

  describe('búsqueda y temas al elegir qué asignar', () => {
    const animales = { id: 't-animales', nombre: 'Animales' };
    const familia = { id: 't-familia', nombre: 'Familia' };

    beforeEach(() => {
      servidor.cuentos = [
        { id: 'gato', nivelId: 'nivel-a', titulo: 'El gato Misi', estado: 'publicado', origen: 'servidor', temas: [animales], paginas: [{ numeroPagina: 1, textoCompleto: 'Misi come', palabras: [{ texto: 'Misi' }] }] },
        { id: 'mama', nivelId: 'nivel-a', titulo: 'Mamá y yo', estado: 'publicado', origen: 'servidor', temas: [familia], paginas: [] },
        { id: 'granja', nivelId: 'nivel-a', titulo: 'Granja', tipo: 'actividad', estado: 'publicado', origen: 'servidor', temas: [animales], paginas: [] },
        { id: 'suelto', nivelId: 'nivel-a', titulo: 'Sin tema aún', estado: 'publicado', origen: 'servidor', paginas: [] },
      ];
    });

    const opciones = () => within(screen.getByLabelText('Cuento y juegos')).getAllByRole('option').map((o) => o.textContent);

    it('agrupa por tema y deja los que no tienen tema al final', () => {
      abrir();

      const grupos = within(screen.getByLabelText('Cuento y juegos')).getAllByRole('group').map((g) => g.getAttribute('label'));
      expect(grupos).toEqual(['Animales', 'Familia', 'Sin tema']);
    });

    it('busca por título, sin tildes ni mayúsculas, y asigna lo que quedó', async () => {
      abrir();

      await userEvent.type(screen.getByLabelText('Buscar cuento o actividad'), 'MAMA');

      expect(opciones()).toEqual(['Mamá y yo · Nivel A']);
      await userEvent.click(screen.getByRole('button', { name: 'Asignar tarea' }));
      expect(servidor.crear).toHaveBeenCalledWith(expect.objectContaining({ cuento: 'mama' }));
    });

    it('busca también en el texto de las páginas', async () => {
      abrir();

      await userEvent.type(screen.getByLabelText('Buscar cuento o actividad'), 'come');

      expect(opciones()).toEqual(['El gato Misi · Nivel A']);
    });

    it('filtra por tema', async () => {
      abrir();

      await userEvent.selectOptions(screen.getByLabelText('Tema'), 'Animales');

      expect(opciones()).toEqual(['El gato Misi · Nivel A', 'Actividad · Granja · Nivel A']);
    });

    it('si nada coincide lo dice y no deja asignar', async () => {
      abrir();

      await userEvent.type(screen.getByLabelText('Buscar cuento o actividad'), 'zzzz');

      expect(screen.getByText('Ningún cuento ni actividad aprobado coincide con la búsqueda.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Asignar tarea' })).toBeDisabled();
    });

    it('Enter en el buscador no envía el formulario de la tarea', async () => {
      abrir();

      await userEvent.type(screen.getByLabelText('Buscar cuento o actividad'), 'gato{Enter}');

      expect(servidor.crear).not.toHaveBeenCalled();
    });
  });

  it('si no se pudo armar el plan sugerido, lo dice y deja reintentar', async () => {
    servidor.plan = { propuestas: null, error: 'No se pudieron cargar las tareas del curso.', reintentar: vi.fn() };
    abrir();

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo armar el plan sugerido: No se pudieron cargar las tareas del curso.');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(servidor.plan.reintentar).toHaveBeenCalled();
  });

  it('lista las tareas con el estado de cada niño que informa el servidor', () => {
    servidor.tareas.data = [tarea()];
    abrir();

    const lista = screen.getByRole('region', { name: 'Tareas asignadas' });
    expect(within(lista).getByText('Todo el curso · Para el 10/12 · Refuerzo de vocales')).toBeInTheDocument();
    expect(within(lista).getByText('1 de 2 hechas')).toBeInTheDocument();
    const estados = within(within(lista).getByRole('list', { name: 'Estado por estudiante' })).getAllByRole('listitem');
    expect(estados[0]).toHaveTextContent('Ana✓ Hecha');
    expect(estados[1]).toHaveTextContent('Beto■ Vencida');
  });

  it('crea una tarea para todo el curso en el servidor y avisa', async () => {
    abrir();

    await userEvent.type(screen.getByLabelText(/Para el día/), '2026-12-15');
    await userEvent.type(screen.getByLabelText(/Nota/), 'Para la casa');
    await userEvent.click(screen.getByRole('button', { name: 'Asignar tarea' }));

    expect(servidor.crear).toHaveBeenCalledWith({ cuento: 'vocal-a', para_todo_el_curso: true, limite: '2026-12-15', nota: 'Para la casa' });
    expect(await screen.findByText('✓ Tarea asignada a todo el curso.')).toBeInTheDocument();
  });

  it('crea una tarea para algunos niños con sus ids', async () => {
    abrir();

    await userEvent.click(screen.getByLabelText('Algunos estudiantes'));
    expect(screen.getByRole('button', { name: 'Asignar tarea' })).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Beto'));
    await userEvent.click(screen.getByRole('button', { name: 'Asignar tarea' }));

    expect(servidor.crear).toHaveBeenCalledWith({ cuento: 'vocal-a', para_todo_el_curso: false, estudiante_ids: ['e2'] });
  });

  it('si el servidor no la acepta, lo dice sin perder lo escrito', async () => {
    servidor.crear.mockRejectedValue(new Error('No se pudo asignar la tarea.'));
    abrir();

    await userEvent.type(screen.getByLabelText(/Nota/), 'Para la casa');
    await userEvent.click(screen.getByRole('button', { name: 'Asignar tarea' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo asignar la tarea.');
    expect(screen.getByLabelText(/Nota/)).toHaveValue('Para la casa');
  });

  it('quita una tarea con confirmación', async () => {
    servidor.tareas.data = [tarea()];
    abrir();

    await userEvent.click(screen.getByRole('button', { name: 'Quitar la tarea La vocal A' }));

    expect(confirmar).toHaveBeenCalledWith(expect.stringContaining('La vocal A'), expect.anything());
    await waitFor(() => expect(servidor.borrar).toHaveBeenCalledWith('t1'));
  });

  it('mientras cargan las tareas lo anuncia, y si fallan permite reintentar', async () => {
    servidor.tareas = { data: [], isPending: true, error: null, refetch: vi.fn() };
    const { unmount } = abrir();
    expect(screen.getByText('Cargando las tareas…')).toBeInTheDocument();
    unmount();

    servidor.tareas = { data: [], isPending: false, error: new Error('No hay conexión con el servidor.'), refetch: vi.fn() };
    abrir();
    expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión con el servidor.');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(servidor.tareas.refetch).toHaveBeenCalled();
  });
});
