import React, { useEffect, useState } from 'react';
import { Circle, Flower2, Square } from 'lucide-react';
import { CANTIDADES, type CantidadRespiros, type VarianteRespiracion } from '@/shared/components/calma/respiraciones';
import { sonarRespiro } from '@/shared/audio/sonidos';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import type { ClaveAudio } from '@/shared/config/audiosInterfaz';
import { useHablar } from '@/shared/hooks/useHablar';
import { useAjustesStore } from '@/shared/store/useAjustesStore';

interface Fase {
  /** Lo que se ve y se dice. */
  texto: string;
  clave?: ClaveAudio;
  ms: number;
  /** Suena la campanita de inhalar (más aguda) o de exhalar; `null` = sin campanita (pausa). */
  campana: boolean | null;
  /** Qué tan grande queda el dibujo al final de la fase (0 chico, 1 grande). */
  tamano: number;
}

const FASES: Record<VarianteRespiracion, Fase[]> = {
  circulo: [
    { texto: 'Inhala', clave: 'inhala', ms: 4000, campana: true, tamano: 1 },
    { texto: 'Exhala', clave: 'exhala', ms: 6000, campana: false, tamano: 0 },
  ],
  flor: [
    { texto: 'Huele la flor', ms: 4000, campana: true, tamano: 1 },
    { texto: 'Sopla la vela', ms: 6000, campana: false, tamano: 0 },
  ],
  globo: [
    { texto: 'Infla el globo', ms: 4000, campana: true, tamano: 1 },
    { texto: 'Suelta el aire', ms: 6000, campana: false, tamano: 0 },
  ],
  cuadrada: [
    { texto: 'Inhala', clave: 'inhala', ms: 4000, campana: true, tamano: 1 },
    { texto: 'Mantén', ms: 4000, campana: null, tamano: 1 },
    { texto: 'Exhala', clave: 'exhala', ms: 4000, campana: false, tamano: 0 },
    { texto: 'Mantén', ms: 4000, campana: null, tamano: 0 },
  ],
};

/** Esquinas por las que pasa el punto de la respiración cuadrada, al terminar cada fase (en %). */
const ESQUINAS = [
  { x: 0, y: 0 }, // inhala: sube por la izquierda
  { x: 100, y: 0 }, // mantén: cruza por arriba
  { x: 100, y: 100 }, // exhala: baja por la derecha
  { x: 0, y: 100 }, // mantén: vuelve por abajo
];

const Vela: React.FC = () => (
  <svg viewBox="0 0 60 100" className="w-full h-full" aria-hidden focusable="false">
    <rect x={20} y={40} width={20} height={55} rx={4} fill="#fff7e0" stroke="#2a3a46" strokeWidth={3} />
    <path d="M30 40 L30 32" stroke="#2a3a46" strokeWidth={3} strokeLinecap="round" />
    <path d="M30 8 Q42 22 30 32 Q18 22 30 8Z" fill="#ffc86b" stroke="#2a3a46" strokeWidth={3} />
  </svg>
);

const Globo: React.FC = () => (
  <svg viewBox="0 0 100 120" className="w-full h-full" aria-hidden focusable="false">
    <path d="M50 8 C82 8 90 40 80 62 C73 76 60 84 50 86 C40 84 27 76 20 62 C10 40 18 8 50 8Z" fill="#f2a99a" stroke="#2a3a46" strokeWidth={3} />
    <path d="M50 86 L44 96 L56 96Z" fill="#f2a99a" stroke="#2a3a46" strokeWidth={3} strokeLinejoin="round" />
    <path d="M50 96 Q44 108 52 118" stroke="#2a3a46" strokeWidth={3} fill="none" strokeLinecap="round" />
    <ellipse cx={36} cy={28} rx={7} ry={11} fill="#fff" opacity={0.55} transform="rotate(25 36 28)" />
  </svg>
);

/** Una fase en pantalla: en voz y en imagen. Sin leer: el dibujo crece, se achica o se mueve. */
const Dibujo: React.FC<{ variante: VarianteRespiracion; fase: number; ms: number; crece: boolean; marcha: boolean; movimiento: boolean }> = ({ variante, fase, ms, crece, marcha, movimiento }) => {
  const transicion = (propiedad: string) => (movimiento ? `${propiedad} ${ms}ms ease-in-out` : 'none');

  if (variante === 'cuadrada') {
    // El punto sale de la esquina donde terminó la fase anterior y llega a la siguiente
    const e = marcha || !movimiento ? ESQUINAS[fase] : ESQUINAS[(fase + 3) % 4];
    return (
      <div className="relative w-64 h-64 sm:w-80 sm:h-80 m-6" role="img" aria-label="Un punto recorre un cuadrado: sigue su camino con la respiración">
        <span aria-hidden className="absolute inset-0 border-8 border-white/50 rounded-2xl" />
        <span
          aria-hidden
          data-testid="punto"
          className="absolute w-10 h-10 -ml-5 -mt-5 rounded-full bg-white shadow-lg motion-reduce:transition-none"
          style={{ left: `${e.x}%`, top: `${e.y}%`, transition: movimiento ? `left ${ms}ms linear, top ${ms}ms linear` : 'none' }}
        />
        <span className="absolute inset-0 m-auto w-28 h-28 bg-surface rounded-full p-2 overflow-hidden">
          <OsoCabeza ojosFelices boca="HAPPY" />
        </span>
      </div>
    );
  }

  const escala = (grande: number, chico: number) => (movimiento && crece ? grande : movimiento ? chico : (grande + chico) / 2);

  if (variante === 'circulo') {
    return (
      <div className="relative flex items-center justify-center w-72 h-72 sm:w-96 sm:h-96">
        <span aria-hidden className="absolute inset-0 rounded-full bg-white/20 motion-reduce:transition-none" style={{ transform: `scale(${escala(1, 0.6)})`, transition: transicion('transform') }} />
        <span aria-hidden className="absolute inset-0 rounded-full bg-white/15 motion-reduce:transition-none" style={{ transform: `scale(${escala(0.8, 0.45)})`, transition: transicion('transform') }} />
        <span className="relative block w-36 h-36 sm:w-44 sm:h-44 bg-surface rounded-full p-2 overflow-hidden" role="img" aria-label="Osito respirando contigo">
          <OsoCabeza ojosFelices boca="HAPPY" />
        </span>
      </div>
    );
  }

  if (variante === 'flor') {
    // Inhala: la flor se acerca y crece; exhala: aparece la vela (la flor se aparta)
    const olerFlor = fase === 0;
    return (
      <div className="relative flex items-center justify-center gap-8 w-72 h-72 sm:w-96 sm:h-96" role="img" aria-label={olerFlor ? 'Una flor para oler' : 'Una vela para soplar'}>
        <span className="block w-44 h-44 sm:w-56 sm:h-56 text-[#ffd1e0] motion-reduce:transition-none" style={{ transform: `scale(${escala(1, 0.8)})`, transition: transicion('transform') }}>
          {olerFlor ? <Flower2 className="w-full h-full" strokeWidth={1.5} aria-hidden /> : <span className="block w-1/2 h-full mx-auto"><Vela /></span>}
        </span>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center w-72 h-72 sm:w-96 sm:h-96" role="img" aria-label="Un globo que se infla y se desinfla">
      <span className="block w-56 h-64 motion-reduce:transition-none origin-bottom" style={{ transform: `scale(${escala(1.15, 0.6)})`, transition: transicion('transform') }}>
        <Globo />
      </span>
    </div>
  );
};

interface Props {
  variante: VarianteRespiracion;
  cantidad: CantidadRespiros;
  alTerminar: () => void;
}

/** Respiración guiada: sigue las fases de la variante, con la voz diciendo cada una, tantas veces como se pidió. */
export const Respirar: React.FC<Props> = ({ variante, cantidad, alTerminar }) => {
  const movimiento = useAjustesStore((s) => s.movimiento);
  const hablar = useHablar();
  const fases = FASES[variante];
  const [indice, setIndice] = useState(0);
  const [respiros, setRespiros] = useState(0);
  // El dibujo arranca en reposo y se mueve un instante después de montar, para que la primera fase también se anime
  const [crece, setCrece] = useState(false);
  // El punto de la respiración cuadrada sale de una esquina al empezar cada fase
  const [marcha, setMarcha] = useState(false);
  const fase = fases[indice];

  useEffect(() => {
    if (respiros >= cantidad) {
      alTerminar();
      return;
    }
    if (fase.campana !== null) sonarRespiro(fase.campana);
    // Quien no lee sigue la respiración por la voz
    hablar(fase.texto, fase.clave);
    const empezar = setTimeout(() => {
      setCrece(fase.tamano === 1);
      setMarcha(true);
    }, 60);
    const id = setTimeout(() => {
      setMarcha(false);
      if (indice + 1 < fases.length) setIndice(indice + 1);
      else {
        setIndice(0);
        setRespiros((n) => n + 1);
      }
    }, fase.ms);
    return () => {
      clearTimeout(empezar);
      clearTimeout(id);
    };
  }, [indice, respiros, cantidad, fase, fases.length, alTerminar, hablar]);

  return (
    <div className="flex flex-col items-center gap-8">
      <p className="text-5xl sm:text-6xl font-black text-center" role="status" aria-live="polite">
        {fase.texto}
      </p>
      <Dibujo variante={variante} fase={indice} ms={fase.ms} crece={crece} marcha={marcha} movimiento={movimiento} />
      <ol className="flex items-center gap-3" aria-label={`Respiro ${Math.min(respiros + 1, cantidad)} de ${cantidad}`}>
        {Array.from({ length: cantidad }, (_, i) => (
          <li key={i} aria-hidden className={`w-5 h-5 rounded-full border-2 border-white/80 transition-colors ${i < respiros ? 'bg-white' : i === respiros ? 'bg-white/50' : 'bg-transparent'}`} />
        ))}
      </ol>
    </div>
  );
};

const VARIANTES: { id: VarianteRespiracion; texto: string; icono: React.ReactNode }[] = [
  { id: 'circulo', texto: 'Círculo', icono: <Circle className="w-14 h-14" aria-hidden /> },
  { id: 'flor', texto: 'Flor y vela', icono: <Flower2 className="w-14 h-14" aria-hidden /> },
  { id: 'globo', texto: 'Globo', icono: <span aria-hidden className="block w-12 h-14"><Globo /></span> },
  { id: 'cuadrada', texto: 'Cuadrado', icono: <Square className="w-14 h-14" aria-hidden /> },
];

/** Antes de respirar: cuántos respiros (3, 5 u 8) y de qué forma. Tocar una forma empieza. */
export const ElegirRespiracion: React.FC<{ cantidad: CantidadRespiros; alCambiarCantidad: (n: CantidadRespiros) => void; alElegir: (v: VarianteRespiracion) => void }> = ({
  cantidad,
  alCambiarCantidad,
  alElegir,
}) => {
  const hablar = useHablar();
  return (
    <section aria-label="Elige cómo respirar" className="flex flex-col items-center gap-8">
      <div role="radiogroup" aria-label="Cuántos respiros" className="flex items-center gap-3 rounded-full bg-white/15 p-2">
        {CANTIDADES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={cantidad === n}
            aria-label={`${n} respiros`}
            onClick={() => {
              alCambiarCantidad(n);
              hablar(String(n));
            }}
            className={`flex items-center justify-center gap-1 min-w-16 h-16 px-4 rounded-full border-4 text-2xl font-black cursor-pointer active:scale-95 transition-all ${
              cantidad === n ? 'bg-white text-[#23506b] border-white' : 'bg-white/15 border-white/60'
            }`}
          >
            {/* Los puntos cuentan sin leer; el número ayuda a quien ya lo conoce */}
            <span aria-hidden>{n}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
        {VARIANTES.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => alElegir(v.id)}
            className="flex flex-col items-center justify-center gap-3 w-36 h-36 sm:w-44 sm:h-44 rounded-card bg-white/15 border-4 border-white/70 text-xl sm:text-2xl font-black cursor-pointer hover:bg-white/25 active:scale-95 transition-all"
          >
            {v.icono}
            {v.texto}
          </button>
        ))}
      </div>
    </section>
  );
};
