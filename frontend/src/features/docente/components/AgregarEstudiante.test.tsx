import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgregarEstudiante } from './AgregarEstudiante';

const agregarEstudiante = vi.hoisted(() => vi.fn());
vi.mock('@/api', () => ({ agregarEstudiante }));

const abrir = async () => {
  render(
    <MemoryRouter>
      <AgregarEstudiante />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: /agregar estudiante/i }));
};

describe('AgregarEstudiante', () => {
  beforeEach(() => {
    agregarEstudiante.mockReset();
  });

  it('pide el nombre antes de enviar', async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el nombre.');
    expect(agregarEstudiante).not.toHaveBeenCalled();
  });

  it('agrega con nombre e inicial, confirma y deja el formulario listo para el siguiente', async () => {
    agregarEstudiante.mockResolvedValue({ id: 'e1', nombre: 'Luz', apellido: 'R' });
    await abrir();
    await userEvent.type(screen.getByLabelText('Nombre'), 'Luz');
    await userEvent.type(screen.getByLabelText(/Inicial del apellido/), 'r');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    expect(agregarEstudiante).toHaveBeenCalledWith({ nombre: 'Luz', inicialApellido: 'R' });
    expect(screen.getByRole('status')).toHaveTextContent('Luz R. quedó en el curso.');
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
  });

  it('muestra el mensaje del servidor si falla', async () => {
    agregarEstudiante.mockImplementation(async () => {
      throw new Error('No hay conexión con el servidor.');
    });
    await abrir();
    await userEvent.type(screen.getByLabelText('Nombre'), 'Luz');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));

    expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión con el servidor.');
  });
});
