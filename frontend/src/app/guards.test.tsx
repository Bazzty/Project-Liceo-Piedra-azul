import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { RequireAdmin, RequireAlumno, RequirePersonal, RequireSesionAula } from '@/app/guards';
import { ROUTES } from '@/app/routes';
import { useAuthStore, type User } from '@/shared/store/useAuthStore';

const usuario = (role: User['role'], debeCambiarClave = false): User => ({ id: 'u', nombre: 'N', email: 'n@l.cl', role, debeCambiarClave, revisaCuentos: false });

const renderEn = (ruta: string) =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route element={<RequirePersonal />}>
          <Route path={ROUTES.profesorPanel} element={<p>Panel</p>} />
          <Route path={ROUTES.profesorCambiarClave} element={<p>Cambiar clave</p>} />
          <Route element={<RequireAdmin />}>
            <Route path={ROUTES.profesorUsuarios} element={<p>Cuentas</p>} />
          </Route>
        </Route>
        <Route element={<RequireSesionAula />}>
          <Route path={ROUTES.aulaAlumnos} element={<p>Mosaico</p>} />
        </Route>
        <Route element={<RequireAlumno />}>
          <Route path={ROUTES.menu} element={<p>Menú</p>} />
        </Route>
        <Route path={ROUTES.profesorLogin} element={<p>Login</p>} />
        <Route path={ROUTES.aulaEspera} element={<p>Espera</p>} />
        <Route path={ROUTES.inicio} element={<p>Inicio</p>} />
      </Routes>
    </MemoryRouter>,
  );

const iniciar = (u: User) => useAuthStore.setState({ user: u, role: u.role });

describe('guardas de ruta', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, role: null, sessionType: null, activeStudentId: null, isClassroomSessionActive: false, retomandoSesion: false, retomandoAlumno: false, lugarAlSalir: null });
  });

  it.each(['admin', 'docente'] as const)('RequirePersonal deja pasar a %s', (rol) => {
    iniciar(usuario(rol));
    renderEn(ROUTES.profesorPanel);
    expect(screen.getByText('Panel')).toBeInTheDocument();
  });

  it('RequirePersonal espera mientras se retoma la sesión tras recargar', () => {
    useAuthStore.setState({ retomandoSesion: true });
    renderEn(ROUTES.profesorPanel);
    expect(screen.getByRole('status')).toHaveTextContent('Recuperando tu sesión');
    expect(screen.queryByText('Login')).not.toBeInTheDocument();
  });

  it('RequirePersonal rechaza sin sesión', () => {
    renderEn(ROUTES.profesorPanel);
    expect(screen.getByText('Login')).toBeInTheDocument();
  });

  it('RequirePersonal rechaza a un estudiante', () => {
    useAuthStore.setState({ role: 'estudiante' });
    renderEn(ROUTES.profesorPanel);
    expect(screen.getByText('Login')).toBeInTheDocument();
  });

  it('con contraseña temporal redirige a cambiar la clave, pero deja entrar a esa pantalla', () => {
    iniciar(usuario('docente', true));
    renderEn(ROUTES.profesorPanel);
    expect(screen.getByText('Cambiar clave')).toBeInTheDocument();
  });

  it('la pantalla de cambiar clave es accesible con contraseña temporal', () => {
    iniciar(usuario('docente', true));
    renderEn(ROUTES.profesorCambiarClave);
    expect(screen.getByText('Cambiar clave')).toBeInTheDocument();
  });

  it('RequireAdmin deja pasar al admin y manda al panel a un docente', () => {
    iniciar(usuario('admin'));
    renderEn(ROUTES.profesorUsuarios);
    expect(screen.getByText('Cuentas')).toBeInTheDocument();
  });

  it('RequireAdmin rechaza a un docente', () => {
    iniciar(usuario('docente'));
    renderEn(ROUTES.profesorUsuarios);
    expect(screen.getByText('Panel')).toBeInTheDocument();
  });

  it('RequireSesionAula rechaza el acceso desde casa sin sesión de aula', () => {
    useAuthStore.setState({ sessionType: 'casa' });
    renderEn(ROUTES.aulaAlumnos);
    expect(screen.getByText('Espera')).toBeInTheDocument();
  });

  it('RequireSesionAula acepta con la sesión de aula activa', () => {
    useAuthStore.setState({ isClassroomSessionActive: true });
    renderEn(ROUTES.aulaAlumnos);
    expect(screen.getByText('Mosaico')).toBeInTheDocument();
  });

  it('RequireAlumno exige un alumno elegido', () => {
    renderEn(ROUTES.menu);
    expect(screen.getByText('Inicio')).toBeInTheDocument();
  });

  it('RequireAlumno deja pasar con un alumno elegido', () => {
    useAuthStore.setState({ activeStudentId: 'ana' });
    renderEn(ROUTES.menu);
    expect(screen.getByText('Menú')).toBeInTheDocument();
  });

  it('RequireAlumno espera mientras se retoma la sesión del niño tras recargar', () => {
    useAuthStore.setState({ retomandoAlumno: true });
    renderEn(ROUTES.menu);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('Inicio')).not.toBeInTheDocument();
  });

  it('si la sesión del niño se cierra en el aula con la clase abierta, vuelve al mosaico', () => {
    useAuthStore.setState({ lugarAlSalir: 'aula', isClassroomSessionActive: true });
    renderEn(ROUTES.menu);
    expect(screen.getByText('Mosaico')).toBeInTheDocument();
  });

  it('si la sesión del niño se cierra en casa (o la clase ya terminó), vuelve al inicio', () => {
    useAuthStore.setState({ lugarAlSalir: 'casa', isClassroomSessionActive: true });
    renderEn(ROUTES.menu);
    expect(screen.getByText('Inicio')).toBeInTheDocument();
  });
});
