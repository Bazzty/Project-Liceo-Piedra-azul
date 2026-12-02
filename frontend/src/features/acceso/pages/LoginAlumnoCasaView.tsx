import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Clock, School, Star, Volume2 } from 'lucide-react';
import { loginConCodigo, type IngresoDelAlumno } from '@/api/alumno';
import { ROUTES } from '@/app/routes';
import { AccionesDiscretas } from '@/features/acceso/components/AccionesDiscretas';
import { CasillasCodigo } from '@/features/acceso/components/CasillasCodigo';
import { TarjetaIlustrada } from '@/features/acceso/components/TarjetaIlustrada';
import { TecladoCodigo } from '@/features/acceso/components/TecladoCodigo';
import { LARGO_CODIGO } from '@/features/acceso/codigoAlumno';
import { entrarComoAlumno } from '@/features/acceso/sesionAlumno';
import { Creditos } from '@/shared/components/Creditos';
import { FondoPaisaje } from '@/shared/components/FondoPaisaje';
import type { ClaveAudio } from '@/shared/config/audiosInterfaz';
import { LluviaEstrellas } from '@/shared/components/LluviaEstrellas';
import { OsoBurbuja } from '@/shared/components/OsoBurbuja';
import { useAplicarTema } from '@/shared/hooks/useAplicarTema';
import { useHablar } from '@/shared/hooks/useHablar';
import { Button } from '@/shared/ui';

const BASE = import.meta.env.BASE_URL || '/';
const PICTOGRAMAS_DECORATIVOS = ['mama', 'libro', 'feliz', 'jugar', 'colegio'];
const GIROS = ['-rotate-6', 'rotate-3', '-rotate-2', 'rotate-6', '-rotate-3'];

const ESTRELLAS = [
  { pos: 'top-28 left-10', tam: 'w-7 h-7' },
  { pos: 'top-40 right-12', tam: 'w-9 h-9' },
  { pos: 'bottom-52 left-8', tam: 'w-6 h-6' },
  { pos: 'bottom-60 right-10', tam: 'w-8 h-8' },
];

type TipoDeAviso = 'codigo' | 'pausa' | 'demasiados' | 'sin-conexion';

/** Lo que se le dice al niño cuando algo no sale: un dibujo, una frase corta y la misma frase en voz alta. */
const AVISOS: Record<TipoDeAviso, { pictograma: string; dibujo: string; texto: string; clave?: ClaveAudio; clase: string }> = {
  codigo: {
    pictograma: 'no',
    dibujo: 'Una mano que dice no',
    texto: 'Ese número no está. Intentemos otra vez.',
    clave: 'intentemos',
    clase: 'text-statusDanger bg-statusDanger-bg border-statusDanger',
  },
  pausa: {
    pictograma: 'cansado',
    dibujo: 'Un niño que descansa',
    texto: 'Descansemos un momento.',
    clave: 'descansemos',
    clase: 'text-statusWarn bg-statusWarn-bg border-statusWarn',
  },
  demasiados: {
    pictograma: 'parar',
    dibujo: 'Una señal de pare',
    texto: 'Muchos intentos. Esperemos un momento.',
    clase: 'text-statusWarn bg-statusWarn-bg border-statusWarn',
  },
  'sin-conexion': {
    pictograma: 'ayuda',
    dibujo: 'Una mano que pide ayuda',
    texto: 'No hay internet. Pide ayuda a tu profe.',
    clase: 'text-statusWarn bg-statusWarn-bg border-statusWarn',
  },
};

/** Segundos de espera tras demasiados intentos (el servidor no dice cuánto). */
const ESPERA_DEMASIADOS = 15;

export const LoginAlumnoCasaView: React.FC = () => {
  useAplicarTema();
  const navigate = useNavigate();
  const hablar = useHablar();

  const [codigo, setCodigo] = useState('');
  const [aviso, setAviso] = useState<TipoDeAviso | null>(null);
  const [bloqueadoHasta, setBloqueadoHasta] = useState<number | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const [ingreso, setIngreso] = useState<IngresoDelAlumno | null>(null);
  const [consultando, setConsultando] = useState(false);

  const alumno = ingreso?.estudiante ?? null;
  const segundosRestantes = bloqueadoHasta ? Math.max(0, Math.ceil((bloqueadoHasta - ahora) / 1000)) : 0;
  const bloqueado = segundosRestantes > 0;

  // Cuenta regresiva de la pausa (la dicta el servidor)
  useEffect(() => {
    if (!bloqueadoHasta) return;
    const id = setInterval(() => {
      const t = Date.now();
      setAhora(t);
      if (t >= bloqueadoHasta) {
        setBloqueadoHasta(null);
        setAviso(null);
      }
    }, 500);
    return () => clearInterval(id);
  }, [bloqueadoHasta]);

  // Cada aviso nuevo se dice en voz alta (la cuenta regresiva no lo repite)
  useEffect(() => {
    if (!aviso) return;
    hablar(AVISOS[aviso].texto, AVISOS[aviso].clave);
  }, [aviso, hablar]);

  const escribir = useCallback(
    (d: string) => {
      if (bloqueado || consultando || alumno || codigo.length >= LARGO_CODIGO) return;
      setAviso(null);
      setCodigo((c) => (c.length < LARGO_CODIGO ? c + d : c));
      hablar(d); // dice en voz alta el número que tocó el niño
    },
    [bloqueado, consultando, alumno, codigo.length, hablar],
  );

  const borrar = useCallback(() => {
    if (bloqueado || consultando || alumno) return;
    setAviso(null);
    setCodigo((c) => c.slice(0, -1));
  }, [bloqueado, consultando, alumno]);

  const entrar = useCallback(async () => {
    if (bloqueado || consultando || alumno || codigo.length < LARGO_CODIGO) return;
    setConsultando(true);
    const resultado = await loginConCodigo(codigo);
    setConsultando(false);
    if (resultado.ok) {
      setAviso(null);
      setIngreso(resultado);
      return;
    }
    setAviso(resultado.motivo);
    if (resultado.motivo === 'codigo') setCodigo('');
    if (resultado.motivo === 'pausa' || resultado.motivo === 'demasiados') {
      const segundos = resultado.motivo === 'pausa' ? resultado.segundos : ESPERA_DEMASIADOS;
      setCodigo('');
      setAhora(Date.now());
      setBloqueadoHasta(Date.now() + segundos * 1000);
    }
  }, [alumno, bloqueado, consultando, codigo]);

  // Teclado físico: números, borrar y Enter
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) escribir(e.key);
      else if (e.key === 'Backspace') borrar();
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') entrar();
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, [escribir, borrar, entrar]);

  const empezar = async () => {
    if (!ingreso) return;
    await entrarComoAlumno(ingreso, 'casa');
    navigate(ROUTES.menu);
  };

  const mensajeOso = alumno
    ? `¡Qué bueno verte, ${alumno.nombre}!`
    : aviso === 'pausa'
      ? 'Descansemos un momento.'
      : aviso === 'codigo'
        ? 'Intentemos otra vez.'
        : 'Toca los números de tu tarjeta.';

  const claveOso: ClaveAudio = alumno ? 'hola' : aviso === 'pausa' ? 'descansemos' : aviso === 'codigo' ? 'intentemos' : 'toca_numeros';

  return (
    <div className="min-h-screen bg-app text-primary lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Panel de marca */}
      <aside className="relative overflow-hidden bg-brand text-onBrand px-6 py-5 lg:py-10 lg:px-12 flex flex-col items-center justify-between gap-4 lg:gap-6 lg:sticky lg:top-0 lg:h-screen">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-onBrand/10" aria-hidden />
        <div className="absolute -bottom-32 -left-20 w-96 h-96 rounded-full bg-onBrand/10" aria-hidden />
        {ESTRELLAS.map((e, i) => (
          <Star
            key={i}
            className={`absolute ${e.pos} ${e.tam} text-accent fill-accent animate-flotar`}
            style={{ animationDelay: `${i * 0.8}s` }}
            aria-hidden
          />
        ))}

        <div className="relative self-start flex items-center gap-3">
          <span className="w-12 h-12 rounded-control bg-onBrand/15 border-2 border-onBrand/40 flex items-center justify-center" aria-hidden>
            <BookOpen className="w-7 h-7" />
          </span>
          <div className="leading-tight">
            <p className="text-xl font-black">Leer para Todos</p>
            <p className="text-sm font-bold">Liceo Piedra Azul · Puerto Montt</p>
          </div>
        </div>

        <div className="relative flex flex-col items-center gap-5">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-center">¡Vamos a leer!</h2>
          <OsoBurbuja mensaje={mensajeOso} clave={claveOso} size="lg" />
        </div>

        <ul className="relative flex justify-center gap-2 sm:gap-3" aria-hidden>
          {PICTOGRAMAS_DECORATIVOS.map((nombre, i) => (
            <li key={nombre} className={`w-12 h-12 sm:w-16 sm:h-16 lg:w-20 lg:h-20 bg-white rounded-control p-1.5 shadow-card ${GIROS[i]}`}>
              <img src={`${BASE}pictogramas/arasaac/${nombre}.png`.replace(/\/\//g, '/')} alt="" className="w-full h-full object-contain" />
            </li>
          ))}
        </ul>
      </aside>

      {/* Panel de ingreso */}
      <main className="relative overflow-hidden flex flex-col items-center px-4 py-5 lg:py-6">
        <FondoPaisaje />
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-brand/10" aria-hidden />
        <div className="absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-accent/30" aria-hidden />

        <div className="relative w-full max-w-lg flex justify-end">
          <AccionesDiscretas />
        </div>

        <div className="relative flex-1 w-full max-w-lg flex flex-col justify-center gap-4 py-3">
          <div className="bg-surface rounded-card border-2 border-borderCustom shadow-card p-6 sm:p-8 [@media(max-height:820px)]:py-4 flex flex-col gap-5 [@media(max-height:820px)]:gap-3">
            {alumno ? (
              <div className="flex flex-col items-center gap-5 text-center py-6">
                <LluviaEstrellas />
                <span className="w-36 h-36 rounded-full bg-surface border-4 border-brand shadow-card flex items-center justify-center text-6xl font-black text-brand" aria-hidden>
                  {alumno.nombre.charAt(0).toUpperCase()}
                </span>
                <div>
                  <h1 className="text-4xl font-black text-primary">¡Hola, {alumno.nombre}!</h1>
                  <p className="text-lg font-bold text-secondary mt-1">Vamos a leer.</p>
                </div>
                <Button size="xl" fullWidth onClick={empezar}>
                  Empezar
                </Button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 sm:gap-4">
                  <TarjetaIlustrada className="w-20 sm:w-28 shrink-0" />
                  <div className="flex flex-col gap-1 flex-1">
                    <h1 className="text-2xl sm:text-4xl font-black text-primary">Tu tarjeta</h1>
                    <p className="text-base sm:text-lg font-bold text-secondary">Toca los números.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => hablar('Toca los números de tu tarjeta. Después toca la palomita.', 'toca_numeros')}
                    aria-label="Escuchar las instrucciones"
                    className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-full bg-accent text-onAccent border-2 border-borderStrong flex items-center justify-center cursor-pointer hover:bg-accent-hover transition-colors"
                  >
                    <Volume2 className="w-7 h-7" aria-hidden />
                  </button>
                </div>

                <CasillasCodigo valor={codigo} largo={LARGO_CODIGO} error={aviso === 'codigo' || bloqueado} />

                <div className="min-h-12" role="alert">
                  {aviso ? (
                    <p className={`flex items-center justify-center gap-3 text-center text-base font-extrabold border-2 rounded-control px-4 py-2 ${AVISOS[aviso].clase}`}>
                      <img
                        src={`${BASE}pictogramas/arasaac/${AVISOS[aviso].pictograma}.png`.replace(/\/\//g, '/')}
                        alt={AVISOS[aviso].dibujo}
                        className="w-12 h-12 shrink-0 object-contain bg-white rounded-control p-1"
                      />
                      <span>
                        {AVISOS[aviso].texto}
                        {aviso === 'pausa' && bloqueado ? (
                          <span className="flex items-center justify-center gap-1">
                            <Clock className="w-5 h-5 shrink-0" aria-hidden />
                            {segundosRestantes}
                          </span>
                        ) : null}
                      </span>
                    </p>
                  ) : null}
                </div>

                <TecladoCodigo
                  onDigito={escribir}
                  onBorrar={borrar}
                  onEntrar={entrar}
                  puedeEntrar={codigo.length === LARGO_CODIGO && !consultando}
                  disabled={bloqueado || consultando}
                />

                <div className="flex flex-col items-center gap-1 border-t-2 border-borderCustom pt-3">
                  <Button variant="ghost" size="sm" onClick={() => navigate(ROUTES.aulaEspera)}>
                    <School className="w-4 h-4" aria-hidden />
                    Estoy en el laboratorio
                  </Button>
                </div>
              </>
            )}
          </div>
          <div className="text-center text-sm font-semibold text-secondary">
            <Creditos />
          </div>
        </div>
      </main>
    </div>
  );
};
