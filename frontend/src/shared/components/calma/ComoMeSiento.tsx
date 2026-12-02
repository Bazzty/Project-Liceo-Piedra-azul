import React from 'react';
import { ChevronsRight, Volume2 } from 'lucide-react';
import type { EmocionCalma } from '@/types';
import { CaraEmocion } from '@/shared/components/calma/CaraEmocion';
import { EMOCIONES } from '@/shared/components/calma/constantes';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import { useHablar } from '@/shared/hooks/useHablar';

interface Props {
  alElegir: (emocion: EmocionCalma) => void;
  alSaltar: () => void;
}

/** Primera pantalla de la calma: seis caritas grandes. El osito le dice que está bien sentirse así. Se puede saltar. */
export const ComoMeSiento: React.FC<Props> = ({ alElegir, alSaltar }) => {
  const hablar = useHablar();
  return (
    <section aria-label="¿Cómo me siento?" className="flex flex-col items-center gap-6">
      <div className="flex items-center gap-4">
        <span className="block w-28 h-28 bg-surface rounded-full p-2 overflow-hidden" role="img" aria-label="Osito">
          <OsoCabeza ojosFelices boca="HAPPY" />
        </span>
        <button
          type="button"
          onClick={() => hablar('¿Cómo te sientes?')}
          aria-label="Escuchar: ¿Cómo te sientes?"
          className="w-16 h-16 rounded-full bg-white text-[#23506b] flex items-center justify-center cursor-pointer hover:bg-white/90"
        >
          <Volume2 className="w-8 h-8" aria-hidden />
        </button>
      </div>
      <h2 className="sr-only">¿Cómo te sientes?</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6">
        {EMOCIONES.map((e) => (
          <div key={e.id} className="relative">
            <button
              type="button"
              onClick={() => alElegir(e.id)}
              className="flex flex-col items-center justify-center gap-2 w-40 h-40 sm:w-48 sm:h-48 rounded-card bg-white/15 border-4 border-white/70 text-2xl sm:text-3xl font-black cursor-pointer hover:bg-white/25 active:scale-95 transition-all"
            >
              <CaraEmocion emocion={e.id} />
              {e.etiqueta}
            </button>
            <button
              type="button"
              onClick={() => hablar(e.etiqueta)}
              aria-label={`Escuchar: ${e.etiqueta}`}
              className="absolute top-2 right-2 w-11 h-11 rounded-full bg-white text-[#23506b] flex items-center justify-center cursor-pointer hover:bg-white/90"
            >
              <Volume2 className="w-6 h-6" aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={alSaltar}
        aria-label="Saltar"
        className="flex items-center justify-center gap-2 min-w-16 min-h-16 px-6 rounded-full bg-white/15 border-4 border-white/60 text-xl font-black cursor-pointer hover:bg-white/25 active:scale-95 transition-all"
      >
        <ChevronsRight className="w-8 h-8" aria-hidden />
        Saltar
      </button>
    </section>
  );
};
