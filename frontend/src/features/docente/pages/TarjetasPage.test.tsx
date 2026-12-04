import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TarjetasPage } from '@/features/docente/pages/TarjetasPage';

// El panel pregunta con su propio diálogo (confirmar), no con window.confirm: aquí se decide la respuesta.
const confirmar = vi.hoisted(() => vi.fn<(mensaje: string, opciones?: object) => Promise<boolean>>(async () => true));
vi.mock('@/shared/ui/confirmar', () => ({ confirmar, cancelarConfirmaciones: vi.fn() }));

const estado = vi.hoisted(() => ({
  alumnos: [] as { id: string; nombre: string }[],
  generarCodigo: vi.fn(),
}));

vi.mock('@/api', () => ({ useAlumnos: () => estado.alumnos }));
vi.mock('@/api/docenteServidor', () => ({
  generarCodigo: estado.generarCodigo,
  mensajeDeError: (e: unknown, respaldo: string) => (e instanceof Error ? e.message : respaldo),
}));
vi.mock('@/features/docente/AdminLayout', () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const abrir = () =>
  render(
    <MemoryRouter>
      <TarjetasPage />
    </MemoryRouter>,
  );

describe('TarjetasPage', () => {
  beforeEach(() => {
    estado.alumnos = [];
    estado.generarCodigo.mockReset();
    confirmar.mockReset().mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it('sin estudiantes avisa y no se rompe', () => {
    abrir();

    expect(screen.getByText(/Aún no hay estudiantes/)).toBeInTheDocument();
    expect(screen.getByText('0 estudiantes · 0 tarjetas generadas ahora')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generar tarjetas de todo el curso' })).toBeDisabled();
  });

  it('genera la tarjeta en el servidor, muestra el código grande con su aviso y ofrece una nueva', async () => {
    estado.alumnos = [{ id: 'e1', nombre: 'Ana' }];
    estado.generarCodigo.mockResolvedValue('48213');
    abrir();

    await userEvent.click(screen.getByRole('button', { name: 'Generar tarjeta de Ana' }));

    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(estado.generarCodigo).toHaveBeenCalledWith('e1');
    const grande = await screen.findByRole('status');
    expect(within(grande).getByText('48213')).toBeInTheDocument();
    expect(within(grande).getByText(/Este código se muestra solo ahora/)).toBeInTheDocument();
    expect(screen.getByText('Código: 4 8 2 1 3')).toBeInTheDocument();

    estado.generarCodigo.mockResolvedValue('90017');
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarjeta de Ana' }));
    expect(confirmar).toHaveBeenLastCalledWith(expect.stringContaining('El anterior dejará de funcionar'), expect.anything());
    expect(await screen.findByText('90017')).toBeInTheDocument();
  });

  it('si se cancela la confirmación no pide ningún código', async () => {
    estado.alumnos = [{ id: 'e1', nombre: 'Ana' }];
    confirmar.mockResolvedValue(false);
    abrir();

    await userEvent.click(screen.getByRole('button', { name: 'Generar tarjeta de Ana' }));

    expect(estado.generarCodigo).not.toHaveBeenCalled();
  });

  it('genera las de todo el curso, con confirmación, y cuenta las tarjetas', async () => {
    estado.alumnos = [
      { id: 'e1', nombre: 'Ana' },
      { id: 'e2', nombre: 'Beto' },
    ];
    estado.generarCodigo.mockResolvedValueOnce('11111').mockResolvedValueOnce('22222');
    abrir();

    await userEvent.click(screen.getByRole('button', { name: 'Generar tarjetas de todo el curso' }));

    expect(confirmar).toHaveBeenCalledWith(expect.stringContaining('2 estudiantes'), expect.anything());
    expect(await screen.findByText('2 estudiantes · 2 tarjetas generadas ahora')).toBeInTheDocument();
    expect(screen.getByText('Código: 2 2 2 2 2')).toBeInTheDocument();
  });

  it('muestra el error del servidor (p. ej. sin clave configurada) sin dejar tarjetas', async () => {
    estado.alumnos = [{ id: 'e1', nombre: 'Ana' }];
    estado.generarCodigo.mockRejectedValue(new Error('El servidor no tiene configurada la clave de las tarjetas.'));
    abrir();

    await userEvent.click(screen.getByRole('button', { name: 'Generar tarjeta de Ana' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('no tiene configurada la clave'));
    expect(screen.getByText('1 estudiante · 0 tarjetas generadas ahora')).toBeInTheDocument();
  });
});
