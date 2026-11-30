import React, { lazy, Suspense } from 'react';
import { MuestraComponentes } from '@/features/muestra/MuestraComponentes';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAdmin, RequireAlumno, RequirePersonal, RequireSesionAula } from './guards';
import { ROUTES } from './routes';
import { LoginProfesorView } from '@/features/acceso/pages/LoginProfesorView';
import { LoginAlumnoCasaView } from '@/features/acceso/pages/LoginAlumnoCasaView';
import { EsperaAulaView } from '@/features/acceso/pages/EsperaAulaView';
import { MosaicoAlumnos } from '@/features/acceso/pages/MosaicoAlumnos';
import { VistaPrincipal } from '@/features/inicio/VistaPrincipal';
import { NivelesView } from '@/features/aprender/pages/NivelesView';
import { CatalogoCuentos } from '@/features/aprender/pages/CatalogoCuentos';
import { ActividadesView } from '@/features/aprender/actividades/ActividadesView';
import { MiCuentoView } from '@/features/micuento/MiCuentoView';
import { MiCuentoGuardadoView, MisCuentosView } from '@/features/micuento/MisCuentosView';
import { LecturaView } from '@/features/aprender/pages/LecturaView';
import { TableroGlobal } from '@/features/tablero/components/TableroGlobal';

// El panel docente se descarga solo cuando se entra a él: el alumno no carga ese código.
const ActividadesPage = lazy(() => import('@/features/docente/pages/ActividadesPage').then((m) => ({ default: m.ActividadesPage })));
const CurriculoPage = lazy(() => import('@/features/docente/pages/CurriculoPage').then((m) => ({ default: m.CurriculoPage })));
const InformePage = lazy(() => import('@/features/docente/pages/InformePage').then((m) => ({ default: m.InformePage })));
const ControlAulaView = lazy(() => import('@/features/docente/pages/ControlAulaView').then((m) => ({ default: m.ControlAulaView })));
const AdminDashboard = lazy(() => import('@/features/docente/pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const CuentosPage = lazy(() => import('@/features/docente/pages/CuentosPage').then((m) => ({ default: m.CuentosPage })));
const TarjetasPage = lazy(() => import('@/features/docente/pages/TarjetasPage').then((m) => ({ default: m.TarjetasPage })));
const EstudiantesPage = lazy(() => import('@/features/docente/pages/EstudiantesPage').then((m) => ({ default: m.EstudiantesPage })));
const CambiarClavePage = lazy(() => import('@/features/docente/pages/CambiarClavePage').then((m) => ({ default: m.CambiarClavePage })));
const UsuariosPage = lazy(() => import('@/features/docente/pages/UsuariosPage').then((m) => ({ default: m.UsuariosPage })));
const TableroPage = lazy(() => import('@/features/docente/pages/TableroPage').then((m) => ({ default: m.TableroPage })));

const Cargando: React.FC = () => (
  <p role="status" className="p-6 text-center">
    Cargando…
  </p>
);

export const App: React.FC = () => (
  <>
  <Suspense fallback={<Cargando />}>
  <Routes>
    {/* Acceso */}
    <Route path={ROUTES.inicio} element={<LoginAlumnoCasaView />} />
    <Route path={ROUTES.muestra} element={<MuestraComponentes />} />
    <Route path={ROUTES.profesorLogin} element={<LoginProfesorView />} />
    <Route path={ROUTES.aulaEspera} element={<EsperaAulaView />} />

    {/* Docente */}
    <Route element={<RequirePersonal />}>
      <Route path={ROUTES.profesorAula} element={<ControlAulaView />} />
      <Route path={ROUTES.profesorPanel} element={<AdminDashboard />} />
      <Route path={ROUTES.profesorEstudiantes} element={<EstudiantesPage />} />
      <Route path={ROUTES.profesorActividades} element={<ActividadesPage />} />
      <Route path={ROUTES.profesorInforme(':alumnoId')} element={<InformePage />} />
      <Route path={ROUTES.profesorCurriculo} element={<CurriculoPage />} />
      <Route path={ROUTES.profesorCuentos} element={<CuentosPage />} />
      <Route path={ROUTES.profesorTarjetas} element={<TarjetasPage />} />
      <Route path={ROUTES.profesorTablero} element={<TableroPage />} />
      <Route path={ROUTES.profesorCambiarClave} element={<CambiarClavePage />} />
      <Route element={<RequireAdmin />}>
        <Route path={ROUTES.profesorUsuarios} element={<UsuariosPage />} />
      </Route>
    </Route>

    {/* Aula */}
    <Route element={<RequireSesionAula />}>
      <Route path={ROUTES.aulaAlumnos} element={<MosaicoAlumnos />} />
    </Route>

    {/* Alumno */}
    <Route element={<RequireAlumno />}>
      <Route path={ROUTES.menu} element={<VistaPrincipal />} />
      <Route path={ROUTES.miCuento} element={<MiCuentoView />} />
      <Route path={ROUTES.misCuentos} element={<MisCuentosView />} />
      <Route path={ROUTES.miCuentoGuardado(':cuentoId')} element={<MiCuentoGuardadoView />} />
      <Route path={ROUTES.aprender} element={<NivelesView />} />
      <Route path={`${ROUTES.aprender}/:nivelId`} element={<CatalogoCuentos />} />
      <Route path={`${ROUTES.aprender}/:nivelId/:cuentoId`} element={<LecturaView />} />
      <Route path={`${ROUTES.aprender}/:nivelId/:cuentoId/jugar`} element={<ActividadesView />} />
    </Route>

    <Route path="*" element={<Navigate to={ROUTES.inicio} replace />} />
  </Routes>
  </Suspense>
  <TableroGlobal />
  </>
);

export default App;
