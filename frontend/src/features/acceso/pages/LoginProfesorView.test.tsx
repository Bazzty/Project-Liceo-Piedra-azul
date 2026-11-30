import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginProfesorView } from '@/features/acceso/pages/LoginProfesorView';
import { ROUTES } from '@/app/routes';
import { olvidarSesionDelServidor } from '@/api/servidor';
import { useAuthStore } from '@/shared/store/useAuthStore';

const respuesta = (cuerpo: unknown, estado = 200) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const usuario = (extra: object = {}) => ({ id: 4, nombre: 'Ana Docente', email: 'ana@liceo.cl', rol: 'docente', debe_cambiar_clave: false, ...extra });

const renderLogin = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.profesorLogin]}>
      <Routes>
        <Route path={ROUTES.profesorLogin} element={<LoginProfesorView />} />
        <Route path={ROUTES.profesorPanel} element={<p>Panel docente</p>} />
        <Route path={ROUTES.profesorCambiarClave} element={<p>Cambiar clave</p>} />
      </Routes>
    </MemoryRouter>,
  );

const ingresar = async () => {
  await userEvent.type(screen.getByLabelText('Correo electrónico'), 'ana@liceo.cl');
  await userEvent.type(screen.getByLabelText(/Contraseña/), 'mi-clave');
  await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
};

describe('LoginProfesorView', () => {
  beforeEach(() => {
    olvidarSesionDelServidor();
    useAuthStore.setState({ user: null, role: null });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('con credenciales malas muestra el error y no entra', async () => {
    vi.stubGlobal('fetch', respuesta({ message: 'x' }, 401));
    renderLogin();
    await ingresar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos.');
    expect(screen.queryByText('Panel docente')).not.toBeInTheDocument();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('con una cuenta docente entra al panel con el rol que dice el servidor', async () => {
    vi.stubGlobal('fetch', respuesta({ token: '1|a', usuario: usuario() }));
    renderLogin();
    await ingresar();

    expect(await screen.findByText('Panel docente')).toBeInTheDocument();
    expect(useAuthStore.getState().role).toBe('docente');
    expect(useAuthStore.getState().user).toMatchObject({ id: '4', nombre: 'Ana Docente', debeCambiarClave: false });
  });

  it('con una cuenta administradora el rol es admin', async () => {
    vi.stubGlobal('fetch', respuesta({ token: '1|a', usuario: usuario({ rol: 'admin' }) }));
    renderLogin();
    await ingresar();

    await screen.findByText('Panel docente');
    expect(useAuthStore.getState().role).toBe('admin');
  });

  it('con contraseña temporal va a cambiar la clave', async () => {
    vi.stubGlobal('fetch', respuesta({ token: '1|a', usuario: usuario({ debe_cambiar_clave: true }) }));
    renderLogin();
    await ingresar();

    expect(await screen.findByText('Cambiar clave')).toBeInTheDocument();
    expect(useAuthStore.getState().user?.debeCambiarClave).toBe(true);
  });

  it('sin conexión avisa y no entra', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sin red')));
    renderLogin();
    await ingresar();

    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión con el servidor. Intenta de nuevo.');
    expect(screen.queryByText('Panel docente')).not.toBeInTheDocument();
  });

  it('con demasiados intentos pide esperar', async () => {
    vi.stubGlobal('fetch', respuesta({ message: 'Too Many Attempts.' }, 429));
    renderLogin();
    await ingresar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos. Espera un minuto y vuelve a intentar.');
  });

  it('mientras espera el botón dice «Ingresando…» y está deshabilitado', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    renderLogin();
    await ingresar();

    expect(screen.getByRole('button', { name: 'Ingresando…' })).toBeDisabled();
  });

  it('sin correo o contraseña no llama al servidor', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Escribe tu correo y tu contraseña.');
    expect(f).not.toHaveBeenCalled();
  });

  it('no existe la cuenta de demostración ni la elección de rol', () => {
    renderLogin();
    expect(screen.queryByRole('button', { name: /demostración/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });
});
