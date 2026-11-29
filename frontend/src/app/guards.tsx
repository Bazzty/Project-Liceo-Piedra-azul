import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { ROUTES } from './routes';

/** Personal con sesión iniciada (admin, docente o revisor). Con contraseña temporal, solo puede ir a cambiarla. */
export const RequirePersonal: React.FC = () => {
  const role = useAuthStore((s) => s.role);
  const debeCambiarClave = useAuthStore((s) => s.user?.debeCambiarClave ?? false);
  const { pathname } = useLocation();
  if (role !== 'admin' && role !== 'docente' && role !== 'revisor') return <Navigate to={ROUTES.profesorLogin} replace />;
  if (debeCambiarClave && pathname !== ROUTES.profesorCambiarClave) return <Navigate to={ROUTES.profesorCambiarClave} replace />;
  return <Outlet />;
};

/** Solo administración (cuentas del personal). */
export const RequireAdmin: React.FC = () => {
  const role = useAuthStore((s) => s.role);
  return role === 'admin' ? <Outlet /> : <Navigate to={ROUTES.profesorPanel} replace />;
};

/** El mosaico del aula requiere una sesión de aula activa. */
export const RequireSesionAula: React.FC = () => {
  const isClassroomSessionActive = useAuthStore((s) => s.isClassroomSessionActive);
  return isClassroomSessionActive ? <Outlet /> : <Navigate to={ROUTES.aulaEspera} replace />;
};

/** Pantallas del alumno: requieren haber elegido un alumno. */
export const RequireAlumno: React.FC = () => {
  const activeStudentId = useAuthStore((s) => s.activeStudentId);
  return activeStudentId ? <Outlet /> : <Navigate to={ROUTES.inicio} replace />;
};
