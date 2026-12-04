import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CurriculoPanel } from '@/features/docente/components/CurriculoPanel';
import { useAuthStore } from '@/shared/store/useAuthStore';
import type { EjeDelServidor } from '@/api/servidor';

const api = vi.hoisted(() => ({ listarEjesCurriculares: vi.fn(), editarEjeCurricular: vi.fn() }));
vi.mock('@/api/servidor', () => api);
vi.mock('@/api', () => ({ useAlumnos: () => [], useCuentos: () => [] }));
vi.mock('@/features/docente/components/useActividadesDelCurso', () => ({
  useActividadesDelCurso: () => ({ porEstudiante: new Map(), cargando: false, error: null }),
}));
vi.mock('@/features/docente/useCursoStore', () => ({ useEtiquetaCurso: () => 'Kínder A' }));

const eje: EjeDelServidor = {
  id: 'comprension',
  eje: 'Comprensión de textos escuchados',
  oa: null,
  texto: 'Comprender el contenido explícito.',
  verificado: false,
  niveles: ['D', 'E'],
  juegos: ['escucha'],
  actualizado: null,
};

const sesion = (role: 'admin' | 'docente', revisaCuentos: boolean) =>
  useAuthStore.setState({ user: { id: 'u', nombre: 'N', email: 'n@l.cl', role, debeCambiarClave: false, revisaCuentos }, role });

describe('CurriculoPanel', () => {
  beforeEach(() => {
    api.listarEjesCurriculares.mockReset().mockResolvedValue([eje]);
    api.editarEjeCurricular.mockReset();
  });

  it('muestra los ejes del servidor con su aviso de propuesta por verificar', async () => {
    sesion('docente', false);
    render(<CurriculoPanel />);

    expect(await screen.findByText('Comprensión de textos escuchados')).toBeInTheDocument();
    expect(screen.getByText('Propuesta por verificar.')).toBeInTheDocument();
    expect(screen.getByText(/Nivel D/)).toBeInTheDocument();
  });

  it('una docente sin permiso de revisión no ve «Editar»', async () => {
    sesion('docente', false);
    render(<CurriculoPanel />);

    await screen.findByText('Comprensión de textos escuchados');
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
  });

  it('con permiso edita un eje: envía letras de nivel y muestra lo guardado', async () => {
    sesion('docente', true);
    api.editarEjeCurricular.mockResolvedValue({ ...eje, oa: 'OA 6', verificado: true, niveles: ['D'] });
    render(<CurriculoPanel />);

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Comprensión de textos escuchados' }));
    const formulario = screen.getByRole('form', { name: 'Editar Comprensión de textos escuchados' });
    await userEvent.type(within(formulario).getByLabelText(/Número de OA/), 'OA 6');
    await userEvent.click(within(formulario).getByLabelText(/texto oficial/));
    await userEvent.click(within(formulario).getByLabelText(/Nivel E/));
    await userEvent.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    expect(api.editarEjeCurricular).toHaveBeenCalledWith('comprension', expect.objectContaining({ oa: 'OA 6', verificado: true, niveles: ['D'], juegos: ['escucha'] }));
    expect(await screen.findByText(/OA 6 · Lenguaje Verbal/)).toBeInTheDocument();
    expect(screen.getByText('Texto oficial')).toBeInTheDocument();
  });

  it('no deja guardar sin niveles y muestra el error del servidor', async () => {
    sesion('admin', false);
    api.editarEjeCurricular.mockRejectedValue(new Error('No se pudo guardar el cambio.'));
    render(<CurriculoPanel />);

    await userEvent.click(await screen.findByRole('button', { name: /^Editar/ }));
    const formulario = screen.getByRole('form');
    await userEvent.click(within(formulario).getByLabelText(/Nivel D/));
    await userEvent.click(within(formulario).getByLabelText(/Nivel E/));
    await userEvent.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Elige al menos un nivel.');
    expect(api.editarEjeCurricular).not.toHaveBeenCalled();

    await userEvent.click(within(formulario).getByLabelText(/Nivel D/));
    await userEvent.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(within(formulario).getByRole('alert')).toHaveTextContent('No se pudo guardar el cambio.'));
  });

  it('sin servidor muestra la propuesta incluida y no deja editar', async () => {
    sesion('admin', false);
    api.listarEjesCurriculares.mockRejectedValue(new Error('sin conexión'));
    render(<CurriculoPanel />);

    expect(await screen.findByText(/Sin conexión con el servidor/)).toBeInTheDocument();
    expect(screen.getByText('Conciencia fonológica')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
  });
});
