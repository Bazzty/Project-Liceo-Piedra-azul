import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Check, Gamepad2, Home, Volume2 } from 'lucide-react';
import { crearRegistro, registrarProgreso, useCuento } from '@/api';
import { ROUTES } from '@/app/routes';
import { lugarDeLaSesion, useAuthStore } from '@/shared/store/useAuthStore';
import { PictogramaCard } from '@/features/aprender/components/PictogramaCard';
import { Sticker } from '@/features/estrellas/Sticker';
import { useColeccion } from '@/features/estrellas/useColeccion';
import { sonarAcierto, sonarToque } from '@/shared/audio/sonidos';
import { LayoutEstudiante } from '@/shared/components/LayoutEstudiante';
import { LluviaEstrellas } from '@/shared/components/LluviaEstrellas';
import { OsoBurbuja } from '@/shared/components/OsoBurbuja';
import { useGuideStore } from '@/shared/store/useGuideStore';
import { getPersonajeAudio } from '@/shared/config/audioConfig';
import { callar, useHablar } from '@/shared/hooks/useHablar';
import { useEnPausa } from '@/shared/pausas';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { Button } from '@/shared/ui';
import '@/styles/lectura.css';

const pausa = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Duración estimada de leer una palabra cuando el MP3 no informa su duración. */
const MS_POR_PALABRA = 700;

/** Una página cuenta como leída si escuchó su narración completa o se quedó mirándola al menos este tiempo. */
export const MS_MIRANDO_PAGINA = 4000;

/** Se celebra el cuento si atendió al menos esta fracción de sus páginas (pasarlas todas de corrido no basta). */
const FRACCION_PARA_CELEBRAR = 0.5;

/** Lector dual: pictograma grande + palabra escrita; al escuchar, se resalta la palabra que suena. */
export const LecturaView: React.FC = () => {
  const { nivelId = '', cuentoId } = useParams();
  const navigate = useNavigate();
  const activeStudentId = useAuthStore((s) => s.activeStudentId);
  const supervision = useAuthStore((s) => s.supervision);
  const coleccion = useColeccion(activeStudentId);
  const cuento = useCuento(cuentoId);
  const hablar = useHablar();
  const juegosEnPausa = useEnPausa(activeStudentId, 'juegos');

  const [paginaActual, setPaginaActual] = useState(0);
  const [completada, setCompletada] = useState(false);
  /** Al final: `true` si atendió el cuento (se celebra); `false` si pasó las páginas de corrido (cierre tranquilo). */
  const [celebrar, setCelebrar] = useState(true);
  const [stickerNuevo, setStickerNuevo] = useState<number | null>(null);
  const [palabraActiva, setPalabraActiva] = useState<number | null>(null);
  const [reproduciendo, setReproduciendo] = useState(false);
  const ejecucion = useRef(0);
  const audioActual = useRef<HTMLAudioElement | null>(null);
  // Páginas que escuchó o miró con calma, y desde cuándo está en la página actual
  const paginasAtendidas = useRef(new Set<number>());
  // Se fija al montar (efecto de abajo): leer el reloj durante el render no es puro
  const entradaPagina = useRef(0);

  const [cuentoAnterior, setCuentoAnterior] = useState(cuentoId);
  if (cuentoAnterior !== cuentoId) {
    setCuentoAnterior(cuentoId);
    setPaginaActual(0);
    setCompletada(false);
    setCelebrar(true);
    setStickerNuevo(null);
  }
  useEffect(() => {
    paginasAtendidas.current = new Set();
    entradaPagina.current = Date.now();
  }, [cuentoId]);

  /** Anota la página actual como atendida si el niño se quedó en ella el tiempo suficiente. */
  const anotarTiempoEnPagina = () => {
    if (Date.now() - entradaPagina.current >= MS_MIRANDO_PAGINA) paginasAtendidas.current.add(paginaActual);
  };

  const paginas = useMemo(() => cuento?.paginas ?? [], [cuento]);
  const paginaData = paginas[paginaActual];
  const esUltimaPagina = paginaActual >= paginas.length - 1;
  const palabras = useMemo(() => paginaData?.palabras ?? [], [paginaData]);

  const detener = useCallback(() => {
    ejecucion.current += 1;
    callar();
    audioActual.current?.pause();
    audioActual.current = null;
    setPalabraActiva(null);
    setReproduciendo(false);
  }, []);

  useEffect(() => detener, [detener]);

  const escucharPagina = useCallback(async () => {
    detener();
    const miId = ejecucion.current;
    if (palabras.length === 0) return;
    // detener() ya cortó la voz y el audio del store; nada suena encima de la narración
    setReproduciendo(true);

    const { sonido, vozLenta } = useAjustesStore.getState();
    const tasa = vozLenta ? 0.8 : 1;

    /** `true` si el archivo sonó completo; `false` si no se pudo reproducir (para usar la voz de respaldo). */
    const reproducir = (url: string, alCargar?: (duracionMs: number) => void) =>
      new Promise<boolean>((resolve) => {
        const audio = new Audio(url);
        audio.playbackRate = tasa;
        audioActual.current = audio;
        audio.onloadedmetadata = () => {
          const duracionMs = Number.isFinite(audio.duration) && audio.duration > 0 ? (audio.duration / tasa) * 1000 : palabras.length * MS_POR_PALABRA;
          alCargar?.(duracionMs);
        };
        audio.onended = () => resolve(true);
        audio.onerror = () => resolve(false);
        audio.play().catch(() => resolve(false));
      });

    let paginaLeida = false;
    // Última palabra resaltada por el temporizador: si el MP3 falla a mitad, el respaldo sigue desde ahí.
    let palabraAlcanzada = 0;
    if (sonido && paginaData?.audioPaginaUrl) {
      // Narración de toda la página: se reparte el resaltado en partes iguales
      let temporizador: ReturnType<typeof setInterval> | undefined;
      paginaLeida = await reproducir(paginaData.audioPaginaUrl, (duracionMs) => {
        const paso = duracionMs / palabras.length;
        let indice = 0;
        setPalabraActiva(0);
        temporizador = setInterval(() => {
          indice += 1;
          if (ejecucion.current !== miId || indice >= palabras.length) clearInterval(temporizador);
          else {
            palabraAlcanzada = indice;
            setPalabraActiva(indice);
          }
        }, paso);
      });
      clearInterval(temporizador);
      if (ejecucion.current !== miId) return;
    }

    if (!paginaLeida) {
      // Palabra por palabra (también si el MP3 de la página falló: nunca queda en silencio)
      for (let i = palabraAlcanzada; i < palabras.length; i += 1) {
        if (ejecucion.current !== miId) return;
        setPalabraActiva(i);
        const url = palabras[i].audioUrl;
        const sono = sonido && url ? await reproducir(url) : false;
        if (ejecucion.current !== miId) return;
        if (sono) {
          // sonó la grabación de la palabra
        } else if (sonido) {
          // Sin audio grabado todavía (o falló): se lee con la voz del navegador
          hablar(palabras[i].texto);
          await pausa(Math.max(900, palabras[i].texto.length * 110));
        } else await pausa(900);
        await pausa(150);
      }
    }

    if (ejecucion.current === miId) {
      // Escuchó la página completa: cuenta como leída
      paginasAtendidas.current.add(paginaActual);
      setPalabraActiva(null);
      setReproduciendo(false);
    }
  }, [detener, hablar, palabras, paginaData, paginaActual]);

  const cambiarPagina = (nueva: number) => {
    detener();
    sonarToque();
    anotarTiempoEnPagina();
    if (nueva > paginaActual) useGuideStore.getState().reaccionar('animo');
    entradaPagina.current = Date.now();
    setPaginaActual(nueva);
  };

  const leerOtraVez = () => {
    paginasAtendidas.current = new Set();
    entradaPagina.current = Date.now();
    setPaginaActual(0);
    setCompletada(false);
    setCelebrar(true);
    setStickerNuevo(null);
  };

  const finalizar = async () => {
    detener();
    anotarTiempoEnPagina();
    const atendidas = paginasAtendidas.current.size;
    const loAtendio = atendidas >= Math.ceil(paginas.length * FRACCION_PARA_CELEBRAR);
    setCelebrar(loAtendio);
    if (loAtendio) {
      useGuideStore.getState().reaccionar('feliz');
      sonarAcierto();
    }
    const yaLeido = !!coleccion.progresos?.some((p) => p.cuentoId === cuento?.id && p.completado);
    // El sticker nuevo es el que le toca a este niño, solo si atendió un cuento que no había completado
    const indiceSticker = !loAtendio || yaLeido || supervision ? null : coleccion.siguiente;
    setStickerNuevo(indiceSticker);
    setCompletada(true);
    if (activeStudentId && cuento?.id && !supervision) {
      try {
        const ahora = new Date().toISOString();
        // Pasar las páginas de corrido no completa el cuento (ni da monedas); la docente igual ve el intento
        if (loAtendio) await registrarProgreso({ alumnoId: activeStudentId, cuentoId: cuento.id, completado: true, fechaUltimoAcceso: ahora });
        await crearRegistro({
          alumnoId: activeStudentId,
          tipo: 'lectura',
          cuentoId: cuento.id,
          paginaHasta: paginaActual + 1,
          palabrasEscuchadas: 0,
          detalle: loAtendio
            ? `Terminó «${cuento.titulo}»`
            : `Pasó las páginas de «${cuento.titulo}» sin detenerse (${atendidas} de ${paginas.length} páginas)`,
          lugar: lugarDeLaSesion(useAuthStore.getState().sessionType),
          fecha: ahora,
        });
      } catch (error) {
        console.warn('No se pudo guardar el avance de lectura', error);
      }
    }
  };

  const volverAlCatalogo = () => navigate(ROUTES.catalogo(nivelId));

  if (cuento === null || (cuento && paginas.length === 0)) {
    return (
      <LayoutEstudiante onVolver={volverAlCatalogo}>
        <main className="flex-1 flex flex-col items-center justify-center gap-8 p-6">
          <OsoBurbuja
            mensaje={cuento === null ? 'No encontré ese cuento' : 'Este cuento aún no tiene páginas'}
            size="lg"
            hablarAlAparecer
          />
          <Button variant="accent" size="xl" onClick={volverAlCatalogo}>
            <BookOpen className="w-8 h-8" aria-hidden />
            Ver cuentos
          </Button>
        </main>
      </LayoutEstudiante>
    );
  }

  if (!cuento) {
    return (
      <LayoutEstudiante onVolver={volverAlCatalogo}>
        <main className="flex-1 flex flex-col items-center justify-center gap-6 p-6">
          <BookOpen className="w-20 h-20 text-brand animate-respirar" aria-hidden />
          <p className="text-3xl font-black text-primary">Un momento…</p>
        </main>
      </LayoutEstudiante>
    );
  }

  if (completada && !celebrar) {
    // Pasó las páginas sin escucharlas ni mirarlas: cierre tranquilo, sin premio, invitando a leerlo juntos
    return (
      <LayoutEstudiante
        osito={{ tipo: 'actor', mensaje: '¡Llegaste al final! ¿Lo escuchamos juntos?', reaccionInicial: 'saludo', tiempoVisible: 9000, posicion: 'max-lg:hidden bottom-8 right-8' }}
      >
        <main className="relative flex-1 w-full max-w-3xl mx-auto px-4 py-6 flex flex-col items-center justify-center gap-6 text-center">
          <h1 className="text-4xl sm:text-5xl font-black text-primary bg-surface/90 rounded-full px-8 py-2">¡Llegaste al final!</h1>
          <OsoBurbuja mensaje="¡Llegaste al final! ¿Lo escuchamos juntos?" size="md" hablarAlAparecer className="lg:hidden" />
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Button variant="accent" size="xl" onClick={leerOtraVez}>
              <Volume2 className="w-8 h-8" aria-hidden />
              Leer otra vez
            </Button>
            <Button variant="secondary" size="xl" onClick={volverAlCatalogo}>
              <BookOpen className="w-8 h-8" aria-hidden />
              Otro cuento
            </Button>
            <Button variant="secondary" size="xl" onClick={() => navigate(ROUTES.menu)}>
              <Home className="w-8 h-8" aria-hidden />
              Inicio
            </Button>
          </div>
        </main>
      </LayoutEstudiante>
    );
  }

  if (completada) {
    return (
      <LayoutEstudiante
        osito={{
          tipo: 'actor',
          mensaje: '¡Lo lograste!',
          audioUrl: getPersonajeAudio('felicitaciones'),
          reaccionInicial: 'baile',
          tiempoVisible: 9000,
          posicion: 'max-lg:hidden bottom-8 right-8',
        }}
      >
        <LluviaEstrellas />
        <main className="relative flex-1 w-full max-w-3xl mx-auto px-4 py-6 flex flex-col items-center justify-center gap-6 text-center">
          <h1 className="text-4xl sm:text-5xl font-black text-primary bg-surface/90 rounded-full px-8 py-2">¡Muy bien!</h1>
          <div className="flex flex-wrap items-end justify-center gap-8 sm:gap-14">
            <OsoBurbuja mensaje="¡Lo lograste!" audioUrl={getPersonajeAudio('felicitaciones')} size="md" className="lg:hidden" />
            {stickerNuevo !== null && (
              <div className="flex flex-col items-center gap-2">
                <Sticker indice={stickerNuevo} obtenido size="lg" animar />
                <p className="text-2xl font-black text-primary bg-surface/90 rounded-full px-5 py-1">¡Sticker nuevo!</p>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {!juegosEnPausa && (
              <Button variant="accent" size="xl" onClick={() => navigate(ROUTES.actividades(nivelId, cuento.id ?? ''))}>
                <Gamepad2 className="w-8 h-8" aria-hidden />
                Jugar
              </Button>
            )}
            <Button variant="secondary" size="xl" onClick={volverAlCatalogo}>
              <BookOpen className="w-8 h-8" aria-hidden />
              Otro cuento
            </Button>
            <Button variant="secondary" size="xl" onClick={() => navigate(ROUTES.menu)}>
              <Home className="w-8 h-8" aria-hidden />
              Inicio
            </Button>
          </div>
        </main>
      </LayoutEstudiante>
    );
  }

  const unaPalabra = palabras.length === 1;

  return (
    <LayoutEstudiante
      onVolver={volverAlCatalogo}
      osito={{
        tipo: 'actor',
        lado: 'izquierda',
        mensaje: '¡Vamos a leer!',
        callado: true,
        reaccionInicial: 'saludo',
        tiempoVisible: 6000,
        retraso: 900,
        posicion: 'max-lg:hidden bottom-28 left-4',
      }}
    >
      <main className="relative flex-1 w-full max-w-5xl mx-auto px-4 py-4 sm:py-6 flex flex-col items-center justify-between gap-4">
        <h1 className="sr-only">{cuento.titulo}</h1>

        {/* Avance: una bolita por página */}
        <ol className="flex items-center justify-center gap-3 bg-surface/90 rounded-full px-5 py-2" aria-label={`Página ${paginaActual + 1} de ${paginas.length}`}>
          {paginas.map((_, i) => (
            <li
              key={i}
              aria-hidden
              className={`rounded-full border-2 border-borderStrong transition-all ${
                i === paginaActual ? 'w-6 h-6 bg-accent border-brand' : i < paginaActual ? 'w-4 h-4 bg-brand' : 'w-4 h-4 bg-surface'
              }`}
            />
          ))}
        </ol>

        {/* Pictogramas y palabras. Las flechas grandes van a cada lado; en pantallas angostas pasan abajo para dejarle el ancho al dibujo */}
        <div className="flex-1 w-full grid grid-cols-2 md:grid-cols-[auto_minmax(0,1fr)_auto] content-center items-center justify-items-center gap-3 md:gap-6">
          <button
            type="button"
            onClick={() => cambiarPagina(paginaActual - 1)}
            disabled={paginaActual === 0}
            aria-label="Página anterior"
            className="row-start-2 md:row-start-1 md:col-start-1 w-20 h-20 sm:w-28 sm:h-28 rounded-full bg-surface text-primary border-4 border-borderStrong flex items-center justify-center cursor-pointer hover:border-brand active:scale-95 transition-all shadow-card disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-12 h-12 sm:w-16 sm:h-16" strokeWidth={3} aria-hidden />
          </button>

          <div className="col-span-2 row-start-1 md:col-span-1 md:col-start-2 w-full min-w-0 flex items-center justify-center">
            {unaPalabra ? (
              <PictogramaCard palabra={palabras[0]} grande isHighlighted={reproduciendo} />
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 w-full p-4 sm:p-6 bg-surface/90 rounded-card shadow-card">
                {palabras.map((p, i) => (
                  <PictogramaCard key={`${paginaActual}-${i}`} palabra={p} grande={palabras.length <= 3} isHighlighted={palabraActiva === i} />
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => (esUltimaPagina ? void finalizar() : cambiarPagina(paginaActual + 1))}
            aria-label={esUltimaPagina ? 'Terminar' : 'Página siguiente'}
            className="row-start-2 col-start-2 md:row-start-1 md:col-start-3 w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-brand text-onBrand border-4 border-brand-hover flex items-center justify-center cursor-pointer hover:bg-brand-hover active:scale-95 transition-all shadow-card"
          >
            {esUltimaPagina ? (
              <Check className="w-14 h-14 sm:w-20 sm:h-20" strokeWidth={3} aria-hidden />
            ) : (
              <ArrowRight className="w-14 h-14 sm:w-20 sm:h-20" strokeWidth={3} aria-hidden />
            )}
          </button>
        </div>

        {/* La oración completa, con la palabra que suena resaltada */}
        {palabras.length > 1 && (
          <p className="oracion-lectura">
            <span className="sr-only">{paginaData?.textoCompleto}</span>
            {palabras.map((p, i) => (
              <React.Fragment key={`${paginaActual}-s${i}`}>
                <span className="palabra-oracion" data-activa={palabraActiva === i ? '1' : '0'} aria-hidden>
                  {p.texto}
                </span>{' '}
              </React.Fragment>
            ))}
          </p>
        )}

        {/* Escuchar la página (las flechas para cambiar de página van junto al dibujo) */}
        <div className="flex items-center justify-center gap-4 sm:gap-8 w-full">
          <button
            type="button"
            onClick={() => {
              sonarToque();
              void escucharPagina();
            }}
            className="min-h-20 sm:min-h-24 px-8 sm:px-12 rounded-full bg-accent text-onAccent border-4 border-borderStrong flex items-center gap-4 text-3xl sm:text-4xl font-black cursor-pointer hover:bg-accent-hover active:scale-95 transition-all shadow-card"
          >
            <Volume2 className={`w-10 h-10 sm:w-12 sm:h-12 ${reproduciendo ? 'animate-pulso rounded-full' : ''}`} aria-hidden />
            Escuchar
          </button>
        </div>
      </main>
    </LayoutEstudiante>
  );
};
