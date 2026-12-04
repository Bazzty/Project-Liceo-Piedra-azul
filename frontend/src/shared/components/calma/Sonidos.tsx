import React from 'react';
import { CloudRain, Moon, Square, Trees, Volume2, VolumeX, Waves } from 'lucide-react';
import type { Ambiente, NivelVolumen } from '@/shared/components/calma/sonidosCalma';
import { useHablar } from '@/shared/hooks/useHablar';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useCalmaStore } from '@/shared/store/useCalmaStore';

const ICONO = 'w-14 h-14';
const SONIDOS: { id: Ambiente; texto: string; icono: React.ReactNode }[] = [
  { id: 'lluvia', texto: 'Lluvia', icono: <CloudRain className={ICONO} aria-hidden /> },
  { id: 'mar', texto: 'Mar', icono: <Waves className={ICONO} aria-hidden /> },
  { id: 'bosque', texto: 'Bosque', icono: <Trees className={ICONO} aria-hidden /> },
  { id: 'suave', texto: 'Suave', icono: <Moon className={ICONO} aria-hidden /> },
];

const NIVELES: { nivel: NivelVolumen; texto: string }[] = [
  { nivel: 1, texto: 'Bajito' },
  { nivel: 2, texto: 'Medio' },
  { nivel: 3, texto: 'Más fuerte' },
];

/** Tres barritas que crecen: 1, 2 o 3 encendidas. */
const Barras: React.FC<{ nivel: NivelVolumen }> = ({ nivel }) => (
  <svg viewBox="0 0 36 28" className="w-10 h-8" aria-hidden focusable="false">
    {[1, 2, 3].map((i) => (
      <rect key={i} x={4 + (i - 1) * 11} y={28 - 8 * i} width={8} height={8 * i} rx={2} fill="currentColor" opacity={i <= nivel ? 1 : 0.25} />
    ))}
  </svg>
);

/**
 * Sonidos de calma: lluvia, mar, bosque o un ruido suave. Siguen sonando si el niño pasa a otra actividad;
 * se cortan solos al cerrar la calma. Respetan el ajuste de sonido.
 */
export const Sonidos: React.FC = () => {
  const hablar = useHablar();
  const sonidoActivo = useAjustesStore((s) => s.sonido);
  const ambiente = useCalmaStore((s) => s.ambiente);
  const volumen = useCalmaStore((s) => s.volumen);
  const sonar = useCalmaStore((s) => s.sonar);
  const parar = useCalmaStore((s) => s.parar);
  const setVolumen = useCalmaStore((s) => s.setVolumen);

  if (!sonidoActivo) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" role="status">
        <VolumeX className="w-24 h-24" aria-hidden />
        <p className="text-2xl font-black">El sonido está apagado</p>
      </div>
    );
  }

  return (
    <section aria-label="Sonidos de calma" className="flex flex-col items-center gap-8">
      <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
        {SONIDOS.map((s) => {
          const suena = ambiente === s.id;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={suena}
              onClick={() => {
                if (suena) parar();
                else sonar(s.id);
              }}
              className={`flex flex-col items-center justify-center gap-3 w-36 h-36 sm:w-44 sm:h-44 rounded-card text-2xl font-black cursor-pointer active:scale-95 transition-all ${
                suena ? 'bg-white text-[#23506b] border-4 border-white' : 'bg-white/15 border-4 border-white/70 hover:bg-white/25'
              }`}
            >
              {s.icono}
              {s.texto}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          onClick={parar}
          disabled={!ambiente}
          aria-label="Parar el sonido"
          className="flex items-center justify-center w-20 h-20 rounded-full bg-white text-[#23506b] cursor-pointer active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Square className="w-9 h-9 fill-current" aria-hidden />
        </button>
        <div role="radiogroup" aria-label="Volumen" className="flex items-center gap-3 rounded-full bg-white/15 p-2">
          <Volume2 className="w-8 h-8 ml-2" aria-hidden />
          {NIVELES.map((n) => (
            <button
              key={n.nivel}
              type="button"
              role="radio"
              aria-checked={volumen === n.nivel}
              aria-label={`Volumen ${n.texto}`}
              onClick={() => {
                setVolumen(n.nivel);
                hablar(n.texto);
              }}
              className={`flex items-center justify-center w-16 h-16 rounded-full border-4 cursor-pointer active:scale-95 transition-all ${
                volumen === n.nivel ? 'bg-white text-[#23506b] border-white' : 'bg-white/15 border-white/60'
              }`}
            >
              <Barras nivel={n.nivel} />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
