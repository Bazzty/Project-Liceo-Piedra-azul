import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cancelarConfirmaciones } from '@/shared/ui/confirmar';
import { QueryClientProvider } from '@tanstack/react-query';
import { BookOpen, CreditCard, KeyRound, GraduationCap, LayoutGrid, ListChecks, Menu, MessageSquare, Users, X, type LucideIcon } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { BotonHablar } from '@/shared/components/BotonHablar';
import { MarcaPiedra } from '@/features/docente/components/MarcaPiedra';
import { useThemeStore } from '@/shared/store/useThemeStore';
import { sincronizarCuentosSiHaceFalta, sincronizarEstudiantesSiHaceFalta } from '@/api';
import { clienteDeConsultas } from '@/api/docenteServidor';
import { etiquetaDeCurso, useCursoStore } from '@/features/docente/useCursoStore';

export type AdminSection = 'dashboard' | 'alumnos' | 'actividades' | 'curriculo' | 'cuentos' | 'tarjetas' | 'tablero' | 'usuarios';

const NAV_ITEMS: { id: AdminSection; icono: LucideIcon; etiqueta: string; ruta: string }[] = [
  { id: 'dashboard', icono: LayoutGrid, etiqueta: 'Resumen', ruta: ROUTES.profesorPanel },
  { id: 'alumnos', icono: Users, etiqueta: 'Estudiantes', ruta: ROUTES.profesorEstudiantes },
  { id: 'actividades', icono: ListChecks, etiqueta: 'Actividades', ruta: ROUTES.profesorActividades },
  { id: 'curriculo', icono: GraduationCap, etiqueta: 'Cobertura curricular', ruta: ROUTES.profesorCurriculo },
  { id: 'cuentos', icono: BookOpen, etiqueta: 'Cuentos', ruta: ROUTES.profesorCuentos },
  { id: 'tarjetas', icono: CreditCard, etiqueta: 'Tarjetas de acceso', ruta: ROUTES.profesorTarjetas },
  { id: 'tablero', icono: MessageSquare, etiqueta: 'Tablero de comunicaciones', ruta: ROUTES.profesorTablero },
  { id: 'usuarios', icono: KeyRound, etiqueta: 'Cuentas', ruta: ROUTES.profesorUsuarios },
];

interface AdminLayoutProps {
  children: React.ReactNode;
  activeSection: AdminSection;
}

/** Vacía los cursos y las consultas al servidor que guardó el panel de la cuenta que se va. */
const olvidarDatosDelPanel = () => {
  useCursoStore.setState({ cursos: [], cargado: false, cargadoPara: null, cargadoEn: 0, error: null });
  clienteDeConsultas.clear();
};

/** Marco del panel docente: barra lateral de papel con íconos de colores y contenido en tarjetas. */
export const AdminLayout: React.FC<AdminLayoutProps> = ({ children, activeSection }) => {
  const [menuAbierto, setMenuAbierto] = useState(false);
  // Con pantalla de escritorio el menú siempre está a la vista; por debajo es un cajón que, cerrado, no recibe foco.
  const [escritorio, setEscritorio] = useState(() => typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const consulta = window.matchMedia('(min-width: 1024px)');
    const alCambiar = () => setEscritorio(consulta.matches);
    consulta.addEventListener('change', alCambiar);
    return () => consulta.removeEventListener('change', alCambiar);
  }, []);
  // El cajón del menú (tablet vertical y móvil) se cierra con Escape
  useEffect(() => {
    if (!menuAbierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAbierto(false);
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [menuAbierto]);
  const { user, logout, terminarSupervision } = useAuthStore();
  const navigate = useNavigate();

  // Paleta sobria del panel docente; devuelve la del alumno al salir.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'admin');
    return () => {
      document.documentElement.setAttribute('data-theme', useThemeStore.getState().currentTheme);
    };
  }, []);

  // Si venía de acompañar a un niño, la supervisión termina al volver al panel
  useEffect(() => {
    terminarSupervision();
  }, [terminarSupervision]);

  // Un diálogo de confirmación abierto no sobrevive a un cambio de página ni a la salida del panel (p. ej. sesión vencida)
  const { pathname } = useLocation();
  useEffect(() => cancelarConfirmaciones, [pathname]);

  // Los cursos y sus estudiantes viven en el servidor: al abrir el panel se traen a este navegador.
  const { cursos, cursoId, cargado, cargadoPara, cargar, refrescar, elegir } = useCursoStore();
  const usuarioId = user?.id;
  useEffect(() => {
    if (!usuarioId) return;
    // Otra cuenta en esta pestaña no hereda la lista de la anterior.
    if (!cargado || cargadoPara !== usuarioId) void cargar(usuarioId);
  }, [usuarioId, cargado, cargadoPara, cargar]);
  // Un curso que el admin asignó mientras el panel estaba abierto aparece al volver a la ventana.
  useEffect(() => {
    if (!usuarioId) return;
    const alVolver = () => {
      if (document.visibilityState === 'visible') void refrescar(usuarioId);
    };
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [usuarioId, refrescar]);
  useEffect(() => {
    if (user && cargado) void sincronizarEstudiantesSiHaceFalta(cursoId);
  }, [user, cargado, cursoId]);

  // Los cuentos de las docentes también viven en el servidor.
  useEffect(() => {
    if (user) void sincronizarCuentosSiHaceFalta();
  }, [user]);

  // Cualquier cierre de sesión (el botón, la inactividad, el vencimiento del token) deja limpio lo que se trajo del
  // servidor: la siguiente cuenta de este equipo no debe ver los datos de la anterior.
  useEffect(
    () =>
      useAuthStore.subscribe((estado, anterior) => {
        if (anterior.user && !estado.user) olvidarDatosDelPanel();
      }),
    [],
  );

  const cerrarSesion = () => {
    olvidarDatosDelPanel();
    logout();
    navigate(ROUTES.inicio);
  };

  return (
    <QueryClientProvider client={clienteDeConsultas}>
    <div className="min-h-screen supports-[height:100dvh]:min-h-dvh bg-app text-primary flex flex-col lg:flex-row">
      {/* Barra superior en móvil */}
      <div className="lg:hidden print:hidden bg-rail text-rail-text border-b border-rail-line px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <MarcaPiedra className="w-8 h-8" />
          <span className="text-base font-medium text-primary">Leer para Todos</span>
        </div>
        <div className="flex items-center gap-2">
          <BotonHablar variante="icono" />
          <button
            type="button"
            onClick={() => setMenuAbierto(!menuAbierto)}
            className="min-h-12 min-w-12 flex items-center justify-center rounded-control border border-rail-line text-primary cursor-pointer"
            aria-label={menuAbierto ? 'Cerrar menú' : 'Abrir menú'}
          >
            {menuAbierto ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {menuAbierto && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => setMenuAbierto(false)}
          className="lg:hidden print:hidden fixed inset-0 z-40 bg-black/40 cursor-default"
        />
      )}

      <aside
        inert={!escritorio && !menuAbierto}
        className={`print:hidden fixed inset-y-0 left-0 z-50 w-64 bg-rail text-rail-text flex flex-col justify-between py-5 border-r border-rail-line overflow-y-auto overscroll-contain transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:supports-[height:100dvh]:h-dvh lg:translate-x-0 lg:shrink-0 ${
          menuAbierto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center gap-3 px-5 pb-5">
            <MarcaPiedra className="w-10 h-10 shrink-0" />
            <div className="leading-tight">
              <p className="text-base font-medium text-primary">Leer para Todos</p>
              <p className="mt-0.5 text-xs text-rail-muted">Libro de clases</p>
            </div>
          </div>

          {cursos.length > 0 && (
            <div className="px-5 pb-4">
              {cursos.length === 1 ? (
                <p className="text-sm font-semibold text-primary">
                  <span className="block text-xs font-semibold text-rail-muted">Curso</span>
                  {etiquetaDeCurso(cursos[0])}
                </p>
              ) : (
                <>
                <label htmlFor="curso-actual" className="block text-xs font-semibold text-rail-muted">
                  Curso
                </label>
                <select
                  id="curso-actual"
                  value={cursoId ?? ''}
                  onChange={(e) => elegir(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-control border border-rail-line bg-surface px-3 text-sm font-semibold text-primary"
                >
                  {cursos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {etiquetaDeCurso(c)}
                      {c.docente && user?.role !== 'docente' ? ` (${c.docente.nombre})` : ''}
                    </option>
                  ))}
                </select>
                </>
              )}
            </div>
          )}

          <nav aria-label="Secciones del panel docente" className="px-3 flex flex-col gap-1">
            {NAV_ITEMS.filter((item) => item.id !== 'usuarios' || user?.role === 'admin').map((item) => {
              const activo = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMenuAbierto(false);
                    navigate(item.ruta);
                  }}
                  aria-current={activo ? 'page' : undefined}
                  className={`relative w-full min-h-12 flex items-center gap-3 px-3 py-2.5 rounded-lg text-left cursor-pointer transition-colors ${
                    activo ? 'bg-rail-active text-rail-accent font-medium' : 'text-rail-text hover:bg-black/5'
                  }`}
                >
                  {activo && <span aria-hidden className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-rail-accent" />}
                  <item.icono className={`w-[1.125rem] h-[1.125rem] shrink-0 ${activo ? 'text-rail-accent' : 'text-rail-muted'}`} aria-hidden />
                  <span className="text-[0.9375rem]">{item.etiqueta}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="px-4 pt-4 flex flex-col gap-3">
          <div className="pt-4 border-t border-rail-line">
            <p className="text-xs text-rail-muted">Sesión</p>
            <p className="mt-1 text-base font-medium text-primary truncate">{user?.nombre}</p>
            <p className="text-xs text-rail-muted">{user?.role === 'admin' ? 'Administración' : user?.revisaCuentos ? 'Docente · revisa cuentos' : 'Docente'}</p>
          </div>
          <button
            type="button"
            onClick={cerrarSesion}
            className="min-h-12 rounded-control border border-rail-line bg-white text-sm font-medium text-primary cursor-pointer hover:bg-black/5"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 px-4 sm:px-8 lg:px-10 py-6 md:py-8 flex flex-col gap-5 print:p-0">{children}</main>
    </div>
    </QueryClientProvider>
  );
};
