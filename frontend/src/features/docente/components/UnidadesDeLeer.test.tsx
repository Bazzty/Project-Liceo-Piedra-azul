import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UnidadesDeLeer } from './UnidadesDeLeer';
import { useCursoStore } from '@/features/docente/useCursoStore';

const api = vi.hoisted(() => ({ cambiarUnidadesAbiertas: vi.fn(), sincronizarEstudiantes: vi.fn() }));
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), cambiarUnidadesAbiertas: api.cambiarUnidadesAbiertas }));
vi.mock('@/api/estudiantes', () => ({ sincronizarEstudiantes: api.sincronizarEstudiantes }));

describe('UnidadesDeLeer', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset());
    api.sincronizarEstudiantes.mockResolvedValue(undefined);
    useCursoStore.setState({ cursoId: 'c1', cursos: [{ id: 'c1', nombre: 'Kínder A', anio: 2026 } as never] });
  });

  it('sin curso elegido no aparece', () => {
    useCursoStore.setState({ cursoId: null, cursos: [] });
    render(<UnidadesDeLeer />);
    expect(screen.queryByText('Unidades de Leer')).not.toBeInTheDocument();
  });

  it('parte con la unidad 1 marcada si el curso no trae valor', () => {
    render(<UnidadesDeLeer />);
    expect(screen.getByRole('checkbox', { name: 'Unidad 1 · M y P' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Unidad 2 · L y S' })).not.toBeChecked();
  });

  it('guarda lo marcado, actualiza el curso y sincroniza a los estudiantes', async () => {
    api.cambiarUnidadesAbiertas.mockResolvedValue({ id: 'c1', nombre: 'Kínder A', anio: 2026, unidades_abiertas: ['u1', 'u2'] });
    render(<UnidadesDeLeer />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Unidad 2 · L y S' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar unidades' }));

    await waitFor(() => expect(api.cambiarUnidadesAbiertas).toHaveBeenCalledWith('c1', ['u1', 'u2']));
    expect(await screen.findByRole('status')).toHaveTextContent('Unidades guardadas.');
    expect(api.sincronizarEstudiantes).toHaveBeenCalledWith('c1');
    expect(useCursoStore.getState().cursos[0].unidades_abiertas).toEqual(['u1', 'u2']);
  });

  it('no deja guardar sin ninguna unidad', async () => {
    render(<UnidadesDeLeer />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Unidad 1 · M y P' }));
    expect(screen.getByRole('button', { name: 'Guardar unidades' })).toBeDisabled();
  });

  it('si falla, avisa con role="alert"', async () => {
    api.cambiarUnidadesAbiertas.mockRejectedValue(new Error('No se pudieron guardar las unidades.'));
    render(<UnidadesDeLeer />);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar unidades' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron guardar');
  });
});
