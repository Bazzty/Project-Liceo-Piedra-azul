import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Frown, LayoutGrid, Meh, RotateCcw, Smile, Volume2 } from 'lucide-react';
import { crearRegistro } from '@/api';
import { db } from '@/db/db';
import { lugarDeLaSesion, useAuthStore } from '@/shared/store/useAuthStore';
import type { ActividadCalma, ActividadDeMenuCalma, EmocionCalma, RegistroCalma } from '@/types';
import { Burbujas } from '@/shared/components/calma/Burbujas';
import { ComoMeSiento } from '@/shared/components/calma/ComoMeSiento';
import { actividadSugerida, actividadesPermitidas, EMOCIONES, FONDO_CALMA } from '@/shared/components/calma/constantes';
import { DibujarConLuz } from '@/shared/components/calma/DibujarConLuz';
import { Luciernagas } from '@/shared/components/calma/Luciernagas';
import { MenuCalma } from '@/shared/components/calma/MenuCalma';
import { ElegirRespiracion, Respirar } from '@/shared/components/calma/Respirar';
import { ACTIVIDAD_DE_VARIANTE, type CantidadRespiros, type VarianteRespiracion } from '@/shared/components/calma/respiraciones';
import { Sonidos } from '@/shared/components/calma/Sonidos';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import { useHablar } from '@/shared/hooks/useHablar';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useCalmaStore } from '@/shared/store/useCalmaStore';
import { Button } from '@/shared/ui';

type Animo = NonNullable<RegistroCalma['animo']>;

/* Zona de calma: un fondo propio, quieto y de poco contraste, que no cambia con la paleta elegida.
   Sin puntajes, sin tiempo límite y con una salida siempre a la vista ("Estoy mejor"). */

type Paso = 'emocion' | 'menu' | ActividadDeMenuCalma;

const CARITAS: { animo: Animo; icono: typeof Smile; etiqueta: string }[] = [
  { animo: 'peor', icono: Frown, etiqueta: 'Peor' },
  { animo: 'igual', icono: Meh, etiqueta: 'Igual' },
  { animo: 'mejor', icono: Smile, etiqueta: 'Mejor' },
];

/**
 * Pantalla de calma. Empieza con «¿Cómo me siento?» (se puede saltar), sigue con un menú con las actividades que le
 * dejó la docente (y la sugerida destacada) y termina con tres caritas.
 * Pensada para quien se sobreestimula: un solo movimiento lento por vez, colores suaves y salida siempre visible.
 */
export const CalmaOverlay: React.FC<{ abierto: boolean; onCerrar: () => void }> = ({ abierto, onCerrar }) => {
  const hablar = useHablar();
  const sonido = useAjustesStore((s) => s.sonido);
  const origen = useCalmaStore((s) => s.origen);
  const activeStudentId = useAuthStore((s) => s.activeStudentId);
  const supervision = useAuthStore((s) => s.supervision);
  const alumno = useLiveQuery(() => (activeStudentId ? db.alumnos.get(activeStudentId) : undefined), [activeStudentId]);
  const [paso, setPaso] = useState<Paso>('emocion');
  const [emocion, setEmocion] = useState<EmocionCalma | null>(null);
  const [variante, setVariante] = useState<VarianteRespiracion | null>(null);
  const [cantidad, setCantidad] = useState<CantidadRespiros>(5);
  const [fin, setFin] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  // Qué hizo y desde cuándo: al salir queda un registro para la docente
  const usadas = useRef<ActividadCalma[]>([]);
  const desde = useRef(0);

  // Cada vez que se abre vuelve a «¿Cómo me siento?» (ajuste durante el render)
  const [estabaAbierto, setEstabaAbierto] = useState(abierto);
  if (estabaAbierto !== abierto) {
    setEstabaAbierto(abierto);
    if (abierto) {
      setPaso('emocion');
      setEmocion(null);
      setVariante(null);
      setFin(false);
    }
  }

  const permitidas = actividadesPermitidas(alumno?.calma);
  const sugerida = actividadSugerida(permitidas, alumno?.calma?.sugerida, emocion);

  const anotar = useCallback((a: ActividadCalma) => {
    if (!usadas.current.includes(a)) usadas.current.push(a);
  }, []);

  const salir = useCallback(
    (animo?: Animo) => {
      if (activeStudentId && !supervision) {
        const sentir = animo === 'mejor' ? 'se sintió mejor' : animo === 'igual' ? 'se sintió igual' : animo === 'peor' ? 'se sintió peor' : '';
        void crearRegistro({
          alumnoId: activeStudentId,
          tipo: 'calma',
          detalle: `Usó la calma${sentir ? ` y ${sentir}` : ''}`,
          lugar: lugarDeLaSesion(useAuthStore.getState().sessionType),
          fecha: new Date().toISOString(),
          calma: {
            actividades: usadas.current,
            animo,
            ...(emocion ? { emocion } : {}),
            ...(origen ? { origen } : {}),
            segundos: Math.round((Date.now() - desde.current) / 1000),
          },
        });
      }
      onCerrar();
    },
    [activeStudentId, supervision, onCerrar, emocion, origen],
  );

  // Al abrir se anota la hora; la voz y Escape se ocupan aparte para no reiniciar el registro si cambia lo que usa `salir`
  useEffect(() => {
    if (!abierto) return;
    usadas.current = [];
    desde.current = Date.now();
    hablar('Descansemos un momento.', 'descansemos');
  }, [abierto, hablar]);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && salir();
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto, salir]);

  // Los sonidos de calma se cortan al cerrarla (aunque se cierre sin pasar por `cerrar`) y si se apaga el sonido
  useEffect(() => {
    if (!abierto || !sonido) useCalmaStore.getState().parar();
  }, [abierto, sonido]);
  useEffect(() => () => useCalmaStore.getState().parar(), []);

  // Al abrir, el foco va al primer botón de la calma (la pantalla ya escucha Escape para salir)
  const dialogoRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    dialogoRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [abierto]);

  const terminarRespiros = useCallback(() => {
    setFin(true);
    hablar('¿Cómo estás ahora?', 'como_estas');
  }, [hablar]);

  if (!abierto) return null;

  const elegirEmocion = (e: EmocionCalma) => {
    setEmocion(e);
    setPaso('menu');
    const datos = EMOCIONES.find((x) => x.id === e);
    const hacia = actividadSugerida(permitidas, alumno?.calma?.sugerida, e);
    const nombres: Record<ActividadDeMenuCalma, string> = { respirar: 'respirar', burbujas: 'las burbujas', luciernagas: 'las luces', dibujar: 'dibujar', sonidos: 'los sonidos' };
    if (datos) hablar(`${datos.validacion}${hacia ? ` Te sugiero ${nombres[hacia]}.` : ''}`);
  };

  const elegir = (a: ActividadDeMenuCalma) => {
    // La respiración se anota con su variante cuando el niño la elige; las demás, de una vez
    if (a !== 'respirar') anotar(a);
    setFin(false);
    setVuelta((v) => v + 1);
    setVariante(null);
    setPaso(a);
  };

  const empezarRespiracion = (v: VarianteRespiracion) => {
    anotar(ACTIVIDAD_DE_VARIANTE[v]);
    setFin(false);
    setVuelta((n) => n + 1);
    setVariante(v);
  };

  return (
    <div
      ref={dialogoRef}
      role="dialog"
      aria-modal="true"
      aria-label="Momento de calma"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-between gap-6 text-white p-6 animate-fadeIn overflow-y-auto"
      style={{ background: FONDO_CALMA }}
    >
      <div className="flex-1 w-full flex flex-col items-center justify-center gap-8">
        {paso === 'emocion' && <ComoMeSiento alElegir={elegirEmocion} alSaltar={() => setPaso('menu')} />}
        {paso === 'menu' && <MenuCalma actividades={permitidas} sugerida={sugerida} alElegir={elegir} />}

        {paso === 'respirar' && !variante && <ElegirRespiracion cantidad={cantidad} alCambiarCantidad={setCantidad} alElegir={empezarRespiracion} />}
        {paso === 'respirar' && variante && !fin && <Respirar key={vuelta} variante={variante} cantidad={cantidad} alTerminar={terminarRespiros} />}
        {paso === 'respirar' && variante && fin && (
          <div className="flex flex-col items-center gap-6 text-center">
            <span className="block w-40 h-40 bg-surface rounded-full p-2 overflow-hidden" role="img" aria-label="Osito contento">
              <OsoCabeza ojosFelices boca="HAPPY" />
            </span>
            <p className="text-5xl font-black" role="status">¡Muy bien!</p>
            <Button variant="secondary" size="xl" onClick={() => empezarRespiracion(variante)}>
              <RotateCcw className="w-8 h-8" aria-hidden />
              Otra vez
            </Button>
          </div>
        )}

        {paso === 'burbujas' && <Burbujas key={vuelta} />}
        {paso === 'luciernagas' && <Luciernagas key={vuelta} />}
        {paso === 'dibujar' && <DibujarConLuz key={vuelta} />}
        {paso === 'sonidos' && <Sonidos />}
      </div>

      {/* Salida: tres caritas. Tocar cualquiera cierra y le cuenta a la docente cómo se sintió */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        {paso !== 'menu' && paso !== 'emocion' && (
          <Button variant="secondary" size="xl" onClick={() => setPaso('menu')} aria-label="Otra cosa">
            <LayoutGrid className="w-8 h-8" aria-hidden />
          </Button>
        )}
        <div role="group" aria-label="¿Cómo estás ahora?" className="flex items-center gap-3 rounded-full bg-white/15 p-2">
          <button
            type="button"
            onClick={() => hablar('¿Cómo estás ahora?', 'como_estas')}
            aria-label="Escuchar: ¿Cómo estás ahora?"
            className="w-14 h-14 rounded-full bg-white text-[#23506b] flex items-center justify-center cursor-pointer hover:bg-white/90"
          >
            <Volume2 className="w-7 h-7" aria-hidden />
          </button>
          {CARITAS.map(({ animo, icono: Icono, etiqueta }) => (
            <button
              key={animo}
              type="button"
              onClick={() => salir(animo)}
              aria-label={`${etiqueta}. Salir`}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/20 border-4 border-white/80 flex items-center justify-center cursor-pointer hover:bg-white/35 active:scale-90 transition-all"
            >
              <Icono className="w-10 h-10 sm:w-12 sm:h-12" aria-hidden />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
