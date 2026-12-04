import React from 'react';
import { Heart, Volume2 } from 'lucide-react';
import type { ClaveAudio } from '@/shared/config/audiosInterfaz';
import { useHablar } from '@/shared/hooks/useHablar';

interface Props {
  icono: React.ReactNode;
  texto: string;
  clave?: ClaveAudio;
  onClick: () => void;
  /** Destacada: la que el osito sugiere (un marco fijo y un corazón, sin animación). */
  sugerida?: boolean;
}

/** Una opción grande del menú de calma, con un parlante que dice su nombre (sin leer). */
export const Opcion: React.FC<Props> = ({ icono, texto, clave, onClick, sugerida = false }) => {
  const hablar = useHablar();
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onClick}
        data-sugerida={sugerida ? '1' : undefined}
        className={`flex flex-col items-center justify-center gap-4 w-40 h-40 sm:w-52 sm:h-52 rounded-card text-2xl sm:text-3xl font-black cursor-pointer hover:bg-white/25 active:scale-95 transition-all ${
          sugerida ? 'bg-white/25 border-4 border-[#ffe9a8] ring-4 ring-[#ffe9a8]/60' : 'bg-white/15 border-4 border-white/70'
        }`}
      >
        {icono}
        {texto}
        {sugerida && <span className="sr-only">. El osito te sugiere esta</span>}
      </button>
      {sugerida && (
        <span aria-hidden className="absolute -top-3 -left-3 w-12 h-12 rounded-full bg-[#ffe9a8] text-[#23506b] flex items-center justify-center">
          <Heart className="w-7 h-7 fill-current" />
        </span>
      )}
      <button
        type="button"
        onClick={() => hablar(texto, clave)}
        aria-label={`Escuchar: ${texto}`}
        className="absolute top-2 right-2 w-11 h-11 rounded-full bg-white text-[#23506b] flex items-center justify-center cursor-pointer hover:bg-white/90"
      >
        <Volume2 className="w-6 h-6" aria-hidden />
      </button>
    </div>
  );
};
