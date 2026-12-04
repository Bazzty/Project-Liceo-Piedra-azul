import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, BookOpen, CreditCard } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { iniciarSesionEnServidor } from '@/api/servidor';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { MarcaPiedra } from '@/features/docente/components/MarcaPiedra';
import { useThemeStore } from '@/shared/store/useThemeStore';

const MENSAJES = {
  credenciales: 'Correo o contraseña incorrectos.',
  'sin-conexion': 'No hay conexión con el servidor. Intenta de nuevo.',
  demasiados: 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
} as const;

const CAMPO =
  'min-h-12 w-full rounded-control border border-borderStrong bg-surface px-4 text-base text-primary focus-visible:border-brand';

const BENEFICIOS = [
  { icono: BarChart3, texto: 'Mira el avance de cada niño y quién necesita apoyo.' },
  { icono: CreditCard, texto: 'Imprime las tarjetas de acceso con el código de cada niño.' },
  { icono: BookOpen, texto: 'Crea cuentos con pictogramas y envíalos a revisión.' },
];

/** Ingreso al panel docente: sobrio, con campos vacíos. Solo entra quien el servidor reconoce, y el servidor decide su rol. */
export const LoginProfesorView: React.FC = () => {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState('');
  const [ingresando, setIngresando] = useState(false);

  // Paleta sobria del panel docente también en el ingreso
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'admin');
    return () => {
      document.documentElement.setAttribute('data-theme', useThemeStore.getState().currentTheme);
    };
  }, []);

  const alEnviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ingresando) return;
    if (!correo.trim() || !clave) {
      setError('Escribe tu correo y tu contraseña.');
      return;
    }
    setError('');
    setIngresando(true);
    const resultado = await iniciarSesionEnServidor(correo.trim(), clave);
    setIngresando(false);
    if (!resultado.ok) {
      setError(MENSAJES[resultado.motivo]);
      return;
    }
    const { usuario } = resultado;
    login({ id: usuario.id, nombre: usuario.nombre, email: usuario.email, role: usuario.rol, debeCambiarClave: usuario.debeCambiarClave, revisaCuentos: usuario.revisaCuentos });
    navigate(usuario.debeCambiarClave ? ROUTES.profesorCambiarClave : ROUTES.profesorPanel);
  };

  return (
    <div className="min-h-screen supports-[height:100dvh]:min-h-dvh bg-app text-primary lg:grid lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
      <aside className="bg-rail text-rail-text px-6 py-8 lg:px-14 lg:py-12 flex flex-col justify-between gap-10">
        <div className="flex items-center gap-3">
          <MarcaPiedra className="w-11 h-11" />
          <div className="leading-tight">
            <p className="font-display text-xl font-semibold text-primary">Leer para Todos</p>
            <p className="text-sm text-rail-muted">Liceo Piedra Azul · Puerto Montt</p>
          </div>
        </div>

        <div className="flex flex-col gap-7">
          <h1 className="font-display text-4xl lg:text-[2.5rem] font-semibold leading-[1.15] tracking-tight text-primary">
            Seguimiento del avance de lectura de tus estudiantes
          </h1>
          <ul className="flex flex-col gap-4">
            {BENEFICIOS.map(({ icono: Icono, texto }) => (
              <li key={texto} className="flex items-start gap-3.5">
                <Icono className="w-5 h-5 mt-0.5 shrink-0 text-rail-accent" aria-hidden />
                <span className="text-base leading-relaxed">{texto}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-sm leading-relaxed text-rail-muted">
          Los datos de los estudiantes son confidenciales. Acceso solo para personal autorizado del establecimiento.
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10">
        <form onSubmit={(e) => void alEnviar(e)} noValidate className="w-full max-w-md flex flex-col gap-5" aria-labelledby="titulo-ingreso">
          <div>
            <h2 id="titulo-ingreso" className="font-display text-3xl font-semibold tracking-tight">
              Ingresar
            </h2>
            <p className="mt-1 text-sm text-secondary">Usa tu cuenta del Liceo Piedra Azul.</p>
          </div>

          {error && (
            <p role="alert" className="rounded-control border border-statusDanger bg-statusDanger-bg px-4 py-3 text-sm font-semibold text-statusDanger">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="correo" className="text-sm font-semibold">
              Correo electrónico
            </label>
            <input id="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} className={CAMPO} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="clave" className="text-sm font-semibold">
              Contraseña
            </label>
            <div className="flex items-center rounded-control border border-borderStrong bg-surface pr-2 focus-within:border-brand has-[input:focus-visible]:outline has-[input:focus-visible]:outline-[3px] has-[input:focus-visible]:outline-offset-[3px] has-[input:focus-visible]:outline-brand">
              <input
                id="clave"
                type={verClave ? 'text' : 'password'}
                autoComplete="current-password"
                value={clave}
                onChange={(e) => setClave(e.target.value)}
                className="min-h-12 flex-1 min-w-0 rounded-l-control bg-transparent px-4 text-base text-primary outline-none focus-visible:shadow-none"
              />
              <button
                type="button"
                onClick={() => setVerClave(!verClave)}
                aria-pressed={verClave}
                className="min-h-11 min-w-16 px-3 rounded-control text-sm font-semibold text-brand cursor-pointer hover:bg-app"
              >
                {verClave ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={ingresando}
            className="min-h-[3.25rem] rounded-control bg-brand text-onBrand text-base font-bold cursor-pointer hover:bg-brand-hover transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {ingresando ? 'Ingresando…' : 'Ingresar'}
          </button>

          <button
            type="button"
            onClick={() => navigate(ROUTES.inicio)}
            className="self-center min-h-12 text-sm font-semibold text-secondary underline underline-offset-4 cursor-pointer hover:text-brand"
          >
            Volver al ingreso de estudiantes
          </button>
        </form>
      </main>
    </div>
  );
};
