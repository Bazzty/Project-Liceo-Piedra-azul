import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarioCurso } from './CalendarioCurso';
import { aClave } from './calendario';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAuthStore } from '@/shared/store/useAuthStore';

const api = vi.hoisted(() => ({
  obtenerCalendario: vi.fn(),
  cerrarPeriodo: vi.fn(),
  reabrirPeriodo: vi.fn(),
  listarEstudiantes: vi.fn(),
  crearFecha: vi.fn(),
  crearPeriodo: vi.fn(),
  editarPeriodo: vi.fn(),
  borrarFecha: vi.fn(),
  sincronizarEstudiantes: vi.fn(),
}));
vi.mock('@/api/servidor', () => api);
vi.mock('@/api', () => ({ sincronizarEstudiantes: api.sincronizarEstudiantes }));

const enDias = (n: number) => aClave(new Date(Date.now() + n * 86_400_000));

describe('CalendarioCurso', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset());
    useCursoStore.setState({ cursoId: 'c1', cursos: [{ id: 'c1', nombre: 'Kínder A', anio: 2026 } as never] });
    useAuthStore.setState({ user: { id: 'u1', nombre: 'Ana', role: 'docente' } as never });
    api.listarEstudiantes.mockResolvedValue([
      { id: 'a1', nombre: 'Luz', inicial_apellido: 'R' },
      { id: 'a2', nombre: 'Tomás', inicial_apellido: null },
    ]);
    api.sincronizarEstudiantes.mockResolvedValue(undefined);
  });

  it('si el curso guardado no es de esta cuenta, no pide su calendario', async () => {
    useCursoStore.setState({ cursoId: 'de-otra-cuenta' });
    render(<CalendarioCurso />);

    await new Promise((r) => setTimeout(r, 0));
    expect(api.obtenerCalendario).not.toHaveBeenCalled();
  });

  it('sin semestre definido, ofrece definirlo', async () => {
    api.obtenerCalendario.mockResolvedValue({ periodos: [], fechas: [] });
    render(<CalendarioCurso />);

    expect(await screen.findByText('Define el semestre')).toBeInTheDocument();
  });

  it('la docente corrige el nombre y la fecha de término del semestre en curso', async () => {
    const periodo = { id: 'p1', curso_id: 'c1', nombre: 'Primer semestre', inicio: enDias(-30), fin: enDias(60), cerrado: false };
    api.obtenerCalendario.mockResolvedValue({ periodos: [periodo], fechas: [] });
    api.editarPeriodo.mockResolvedValue({ ...periodo, fin: enDias(70) });
    render(<CalendarioCurso />);

    await userEvent.click(await screen.findByRole('button', { name: 'Editar el primer semestre' }));
    expect(screen.getByText('Corrige el semestre')).toBeInTheDocument();
    const fin = screen.getByLabelText('Fin');
    await userEvent.clear(fin);
    await userEvent.type(fin, enDias(70));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar semestre' }));

    await waitFor(() => expect(api.editarPeriodo).toHaveBeenCalledWith('p1', { nombre: 'Primer semestre', inicio: enDias(-30), fin: enDias(70) }));
    expect(api.crearPeriodo).not.toHaveBeenCalled();
  });

  it('un revisor no ve cómo editar el semestre', async () => {
    useAuthStore.setState({ user: { id: 'u2', nombre: 'Rita', role: 'revisor' } as never });
    api.obtenerCalendario.mockResolvedValue({
      periodos: [{ id: 'p1', curso_id: 'c1', nombre: 'Primer semestre', inicio: enDias(-30), fin: enDias(60), cerrado: false }],
      fechas: [],
    });
    render(<CalendarioCurso />);

    expect(await screen.findByText('Primer semestre:')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar el primer semestre' })).not.toBeInTheDocument();
  });

  it('cerca del fin avisa, y cierra solo tras revisar el resumen y escribir la contraseña', async () => {
    api.obtenerCalendario.mockResolvedValue({
      periodos: [{ id: 'p1', curso_id: 'c1', nombre: 'Segundo semestre', inicio: enDias(-90), fin: enDias(5), cerrado: false }],
      fechas: [{ id: 'f1', curso_id: 'c1', fecha: enDias(2), hora: null, titulo: 'Reunión de apoderados' }],
    });
    api.cerrarPeriodo.mockResolvedValue({ periodo: {}, bajas: 1 });
    render(<CalendarioCurso />);

    expect(await screen.findByText(/Faltan 5 días para el fin del segundo semestre/)).toBeInTheDocument();
    expect(screen.getByText('Reunión de apoderados')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar semestre' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.click(await within(dialogo).findByRole('checkbox', { name: /Tomás/ }));
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Revisar antes de cerrar' }));

    expect(within(dialogo).getByText(/Continúa 1 · sale 1/)).toBeInTheDocument();
    expect(within(within(dialogo).getByRole('list', { name: 'Dejan el curso' })).getByText('Tomás')).toBeInTheDocument();
    await userEvent.type(within(dialogo).getByLabelText('Tu contraseña'), 'clave-de-prueba');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar semestre' }));
    expect(api.cerrarPeriodo).not.toHaveBeenCalled();

    await userEvent.click(within(dialogo).getByRole('checkbox', { name: 'Revisé la lista' }));
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar semestre' }));

    expect(api.cerrarPeriodo).toHaveBeenCalledWith('p1', ['a2'], 'clave-de-prueba');
    expect(api.sincronizarEstudiantes).toHaveBeenCalledWith('c1');
  });

  it('un cierre reciente se puede deshacer con la contraseña, y una clave errónea se avisa', async () => {
    api.obtenerCalendario.mockResolvedValue({
      periodos: [{ id: 'p1', curso_id: 'c1', nombre: 'Primer semestre', inicio: enDias(-120), fin: enDias(-2), cerrado: true, reabrible_hasta: new Date(Date.now() + 5 * 86_400_000).toISOString() }],
      fechas: [],
    });
    api.reabrirPeriodo.mockRejectedValueOnce(new Error('La contraseña no es correcta.')).mockResolvedValue({ periodo: {}, vuelven: 1 });
    render(<CalendarioCurso />);

    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer cierre' }));
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByLabelText('Tu contraseña')).toHaveFocus();
    await userEvent.type(within(dialogo).getByLabelText('Tu contraseña'), 'mala');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Deshacer cierre' }));
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('La contraseña no es correcta.');

    await userEvent.click(within(dialogo).getByRole('button', { name: 'Deshacer cierre' }));
    expect(api.reabrirPeriodo).toHaveBeenLastCalledWith('p1', 'mala');
    expect(api.sincronizarEstudiantes).toHaveBeenCalledWith('c1');
  });

  it('si el semestre cambió en otro lado, al cerrar la ventana o volver a la pestaña se actualiza', async () => {
    const periodo = { id: 'p1', curso_id: 'c1', nombre: 'Primer semestre', inicio: enDias(-120), fin: enDias(-2) };
    api.obtenerCalendario
      .mockResolvedValueOnce({ periodos: [{ ...periodo, cerrado: true, reabrible_hasta: new Date(Date.now() + 86_400_000).toISOString() }], fechas: [] })
      .mockResolvedValue({ periodos: [{ ...periodo, cerrado: false, reabrible_hasta: null }], fechas: [] });
    api.reabrirPeriodo.mockRejectedValue(new Error('Este semestre ya está abierto.'));
    render(<CalendarioCurso />);

    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer cierre' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.type(within(dialogo).getByLabelText('Tu contraseña'), 'clave-de-prueba');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Deshacer cierre' }));
    await userEvent.click(await within(dialogo).findByRole('button', { name: 'Cancelar' }));

    expect(await screen.findByRole('button', { name: 'Cerrar semestre' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deshacer cierre' })).not.toBeInTheDocument();

    const antes = api.obtenerCalendario.mock.calls.length;
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(api.obtenerCalendario.mock.calls.length).toBeGreaterThan(antes));
  });

  it('una fecha puede llevar hora: se muestra junto a la fecha y se envía al guardar', async () => {
    api.obtenerCalendario.mockResolvedValue({
      periodos: [{ id: 'p1', curso_id: 'c1', nombre: 'Segundo semestre', inicio: enDias(-90), fin: enDias(60), cerrado: false }],
      fechas: [{ id: 'f1', curso_id: 'c1', fecha: enDias(2), hora: '18:30', titulo: 'Reunión de apoderados' }],
    });
    api.crearFecha.mockResolvedValue({ id: 'f2' });
    render(<CalendarioCurso />);

    expect(await screen.findByText('18:30')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Agregar fecha/ }));
    await userEvent.type(screen.getByLabelText(/Hora/), '09:15');
    await userEvent.type(screen.getByLabelText('Qué pasa ese día'), 'Acto');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(api.crearFecha).toHaveBeenCalledWith('c1', expect.objectContaining({ hora: '09:15', titulo: 'Acto' }));
  });

  it('sin sesión de personal ve el calendario pero no puede cerrar ni agregar', async () => {
    useAuthStore.setState({ user: null });
    api.obtenerCalendario.mockResolvedValue({
      periodos: [{ id: 'p1', curso_id: 'c1', nombre: 'Segundo semestre', inicio: enDias(-90), fin: enDias(3), cerrado: false }],
      fechas: [],
    });
    render(<CalendarioCurso />);

    expect(await screen.findByText(/Faltan 3 días/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar semestre' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Agregar fecha/ })).not.toBeInTheDocument();
  });
});
