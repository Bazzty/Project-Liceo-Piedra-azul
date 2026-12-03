import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EstudiantesDeBaja } from '@/features/docente/components/EstudiantesDeBaja';
import type { EstudianteDelServidor } from '@/api/servidor';

const api = vi.hoisted(() => ({ listar: vi.fn(), anonimizar: vi.fn() }));

vi.mock('@/api/servidor', async (original) => ({
  ...(await original<typeof import('@/api/servidor')>()),
  listarEstudiantes: api.listar,
  anonimizarEstudiante: api.anonimizar,
}));

const luz = { id: 'luz', curso_id: 'c1', nombre: 'Luz', inicial_apellido: 'R', activo: false } as EstudianteDelServidor;

const abrir = async (puedeBorrarDatos: boolean) => {
  render(<EstudiantesDeBaja cursoId="c1" puedeReactivar puedeBorrarDatos={puedeBorrarDatos} />);
  await userEvent.click(screen.getByRole('button', { name: 'Ver estudiantes dados de baja' }));
  await screen.findByText('Luz R.');
};

describe('EstudiantesDeBaja: borrar los datos de un niño', () => {
  beforeEach(() => {
    api.listar.mockReset().mockResolvedValue([luz]);
    api.anonimizar.mockReset().mockResolvedValue(undefined);
  });

  it('la docente no ve el botón: solo el admin borra datos', async () => {
    await abrir(false);
    expect(screen.queryByRole('button', { name: 'Borrar los datos de Luz' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reactivar a Luz' })).toBeInTheDocument();
  });

  it('el admin confirma con su contraseña, y el niño sale de la lista', async () => {
    await abrir(true);
    await userEvent.click(screen.getByRole('button', { name: 'Borrar los datos de Luz' }));
    expect(screen.getByText(/No se puede deshacer/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Borrar para siempre' })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Escribe tu contraseña para confirmar'), 'secreta');
    await userEvent.click(screen.getByRole('button', { name: 'Borrar para siempre' }));

    expect(api.anonimizar).toHaveBeenCalledWith('luz', 'secreta');
    expect(await screen.findByRole('status')).toHaveTextContent('Se borraron los datos de Luz.');
    expect(screen.queryByText('Luz R.')).not.toBeInTheDocument();
  });

  it('con la contraseña equivocada avisa y no saca al niño', async () => {
    api.anonimizar.mockRejectedValue(new Error('La contraseña no es correcta.'));
    await abrir(true);
    await userEvent.click(screen.getByRole('button', { name: 'Borrar los datos de Luz' }));
    await userEvent.type(screen.getByLabelText('Escribe tu contraseña para confirmar'), 'otra');
    await userEvent.click(screen.getByRole('button', { name: 'Borrar para siempre' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La contraseña no es correcta.');
    expect(screen.getByRole('button', { name: 'Reactivar a Luz' })).toBeInTheDocument();
  });

  it('cancelar cierra la confirmación sin borrar', async () => {
    await abrir(true);
    await userEvent.click(screen.getByRole('button', { name: 'Borrar los datos de Luz' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(api.anonimizar).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Borrar para siempre' })).not.toBeInTheDocument();
  });
});
