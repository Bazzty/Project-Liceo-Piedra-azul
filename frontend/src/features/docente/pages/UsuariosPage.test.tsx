import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UsuariosPage } from '@/features/docente/pages/UsuariosPage';
import { ErrorDeServidor, type UsuarioAdministrado } from '@/api/servidor';
import { useAuthStore } from '@/shared/store/useAuthStore';

const api = vi.hoisted(() => ({
  listarUsuarios: vi.fn(),
  crearUsuario: vi.fn(),
  restablecerClave: vi.fn(),
  cambiarActivo: vi.fn(),
}));
vi.mock('@/api/servidor', async (original) => ({ ...(await original<typeof import('@/api/servidor')>()), ...api }));

const YO: UsuarioAdministrado = { id: '1', nombre: 'Admin Principal', email: 'admin@liceo.cl', rol: 'admin', activo: true, debeCambiarClave: false };
const ANA: UsuarioAdministrado = { id: '2', nombre: 'Ana Docente', email: 'ana@liceo.cl', rol: 'docente', activo: true, debeCambiarClave: true };
const LUIS: UsuarioAdministrado = { id: '3', nombre: 'Luis Revisor', email: 'luis@liceo.cl', rol: 'revisor', activo: false, debeCambiarClave: false };

const renderPagina = async () => {
  render(
    <MemoryRouter>
      <UsuariosPage />
    </MemoryRouter>,
  );
  await screen.findByText('Ana Docente');
};

describe('UsuariosPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset());
    api.listarUsuarios.mockResolvedValue([YO, ANA, LUIS]);
    useAuthStore.setState({ user: { id: '1', nombre: 'Admin Principal', email: 'admin@liceo.cl', role: 'admin', debeCambiarClave: false }, role: 'admin' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    window.print = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('lista las cuentas con rol, estado y clave temporal pendiente', async () => {
    await renderPagina();
    const tabla = screen.getByRole('table', { name: 'Cuentas del personal' });
    expect(within(tabla).getByText('luis@liceo.cl')).toBeInTheDocument();
    expect(within(tabla).getByText('Desactivada')).toBeInTheDocument();
    expect(within(tabla).getByText('Clave temporal pendiente')).toBeInTheDocument();
  });

  it('crear muestra la clave y la agrega a las claves de la sesión', async () => {
    api.crearUsuario.mockResolvedValue({ usuario: { ...ANA, id: '9', nombre: 'Nueva Docente', email: 'nueva@liceo.cl' }, clave: 'Clave-Nueva-77' });
    await renderPagina();

    await userEvent.type(screen.getByLabelText('Nombre'), 'Nueva Docente');
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'nueva@liceo.cl');
    await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(api.crearUsuario).toHaveBeenCalledWith({ nombre: 'Nueva Docente', email: 'nueva@liceo.cl', rol: 'docente' });
    expect(await screen.findByRole('status')).toHaveTextContent('Clave-Nueva-77');
    const lista = screen.getByRole('heading', { name: 'Claves generadas en esta sesión' }).closest('section')!;
    expect(within(lista).getByText('Clave-Nueva-77')).toBeInTheDocument();
    expect(screen.getByText(/Las claves no se podrán ver de nuevo/)).toBeInTheDocument();
  });

  it('muestra el error 422 del servidor', async () => {
    api.crearUsuario.mockRejectedValue(new ErrorDeServidor('Ya existe una cuenta con ese correo.', 422));
    await renderPagina();

    await userEvent.type(screen.getByLabelText('Nombre'), 'Otra');
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'ana@liceo.cl');
    await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una cuenta con ese correo.');
  });

  it('restablecer pide confirmación y agrega la clave', async () => {
    api.restablecerClave.mockResolvedValue({ usuario: ANA, clave: 'Restablecida-55' });
    await renderPagina();

    await userEvent.click(screen.getByRole('button', { name: 'Restablecer clave de Ana Docente' }));

    expect(window.confirm).toHaveBeenCalled();
    expect(api.restablecerClave).toHaveBeenCalledWith('2');
    expect(await screen.findByRole('status')).toHaveTextContent('Restablecida-55');
  });

  it('si no se confirma no se restablece nada', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await renderPagina();
    await userEvent.click(screen.getByRole('button', { name: 'Restablecer clave de Ana Docente' }));
    expect(api.restablecerClave).not.toHaveBeenCalled();
  });

  it('desactivar y activar piden confirmación y actualizan el estado', async () => {
    api.cambiarActivo.mockResolvedValueOnce({ ...ANA, activo: false }).mockResolvedValueOnce({ ...LUIS, activo: true });
    await renderPagina();

    await userEvent.click(screen.getByRole('button', { name: 'Desactivar a Ana Docente' }));
    expect(api.cambiarActivo).toHaveBeenCalledWith('2', false);
    await userEvent.click(screen.getByRole('button', { name: 'Activar a Luis Revisor' }));
    expect(api.cambiarActivo).toHaveBeenCalledWith('3', true);
    expect(window.confirm).toHaveBeenCalledTimes(2);
  });

  it('la cuenta propia no tiene botones de acción', async () => {
    await renderPagina();
    const fila = screen.getByText('Admin Principal', { selector: 'th' }).closest('tr')!;
    expect(within(fila).queryByRole('button')).not.toBeInTheDocument();
  });

  it('el informe tiene nombre, correo y clave, y descargar llama a window.print', async () => {
    api.restablecerClave.mockResolvedValue({ usuario: ANA, clave: 'Informe-Clave-1' });
    await renderPagina();
    expect(screen.getByRole('button', { name: /Descargar informe de claves/ })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Restablecer clave de Ana Docente' }));
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: /Descargar informe de claves/ }));

    expect(window.print).toHaveBeenCalledTimes(1);
    const informe = screen.getByLabelText('Informe de claves');
    expect(within(informe).getByText('Ana Docente')).toBeInTheDocument();
    expect(within(informe).getByText('ana@liceo.cl')).toBeInTheDocument();
    expect(within(informe).getByText('Informe-Clave-1')).toBeInTheDocument();
    expect(within(informe).getByText(`${window.location.origin}/profesor/login`)).toBeInTheDocument();
    expect(within(informe).getByText(/al menos 10 caracteres/)).toBeInTheDocument();
    expect(within(informe).getByText(/Documento confidencial/)).toBeInTheDocument();
  });

  it('las claves no se escriben en localStorage ni sessionStorage', async () => {
    const local = vi.spyOn(Storage.prototype, 'setItem');
    api.restablecerClave.mockResolvedValue({ usuario: ANA, clave: 'Secreta-99' });
    await renderPagina();
    local.mockClear();

    await userEvent.click(screen.getByRole('button', { name: 'Restablecer clave de Ana Docente' }));
    await screen.findByRole('status');

    expect(local).not.toHaveBeenCalled();
  });

  it('«Copiar» usa el portapapeles si existe y se oculta si no', async () => {
    api.restablecerClave.mockResolvedValue({ usuario: ANA, clave: 'X-clave-1234' });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await renderPagina();
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer clave de Ana Docente' }));
    await screen.findByRole('status');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(writeText).toHaveBeenCalledWith('X-clave-1234');
    cleanup();

    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await renderPagina();
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer clave de Ana Docente' }));
    await screen.findByRole('status');
    expect(screen.queryByRole('button', { name: 'Copiar' })).not.toBeInTheDocument();
  });
});
