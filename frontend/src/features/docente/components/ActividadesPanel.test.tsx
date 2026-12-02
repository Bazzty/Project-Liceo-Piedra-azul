import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TareaDelServidor } from '@/api/docenteServidor';
import { ActividadesPanel } from '@/features/docente/components/ActividadesPanel';
import { useCursoStore } from '@/features/docente/useCursoStore';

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
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('no ofrece para asignar las actividades propias, que solo existen en este equipo', () => {
    servidor.cuentos = [
      { id: 'actividad-propia-1', origen: 'local', nivelId: 'nivel-a', titulo: 'Mi actividad', estado: 'publicado', paginas: [] },
      { id: 'sapo', nivelId: 'nivel-a', titulo: 'El sapo', estado: 'publicado', paginas: [] },
    ];
    abrir();

    const opciones = within(screen.getByLabelText('Cuento y juegos')).getAllByRole('option');
    expect(opciones).toHaveLength(1);
    expect(opciones[0]).toHaveTextContent('El sapo');
    // Sí se ven (para editarlas), con la explicación de por qué no se asignan
    expect(screen.getByRole('region', { name: 'Mis actividades propias' })).toHaveTextContent('no se pueden asignar como tarea');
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

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('La vocal A'));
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
