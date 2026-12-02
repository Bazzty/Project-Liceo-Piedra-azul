import React from 'react';
import { Droplets, Music, Paintbrush, Sparkles, Wind } from 'lucide-react';
import type { ActividadDeMenuCalma } from '@/types';
import { NOMBRE_ACTIVIDAD } from '@/shared/components/calma/constantes';
import { Opcion } from '@/shared/components/calma/Opcion';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import type { ClaveAudio } from '@/shared/config/audiosInterfaz';

const ICONO = 'w-14 h-14 sm:w-16 sm:h-16';
const ITEMS: Record<ActividadDeMenuCalma, { icono: React.ReactNode; clave?: ClaveAudio }> = {
  respirar: { icono: <Wind className={ICONO} aria-hidden />, clave: 'respira' },
  burbujas: { icono: <Droplets className={ICONO} aria-hidden />, clave: 'burbujas' },
  luciernagas: { icono: <Sparkles className={ICONO} aria-hidden />, clave: 'luciernagas' },
  dibujar: { icono: <Paintbrush className={ICONO} aria-hidden />, clave: 'dibuja' },
  sonidos: { icono: <Music className={ICONO} aria-hidden /> },
};

interface Props {
  actividades: ActividadDeMenuCalma[];
  sugerida: ActividadDeMenuCalma | null;
  alElegir: (a: ActividadDeMenuCalma) => void;
}

/** Menú de calma: solo las actividades permitidas para el niño, con la sugerida destacada. */
export const MenuCalma: React.FC<Props> = ({ actividades, sugerida, alElegir }) => (
  <>
    <span className="block w-32 h-32 bg-surface rounded-full p-2 overflow-hidden" role="img" aria-label="Osito">
      <OsoCabeza ojosFelices boca="HAPPY" />
    </span>
    <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 max-w-3xl">
      {actividades.map((a) => (
        <Opcion key={a} icono={ITEMS[a].icono} texto={NOMBRE_ACTIVIDAD[a]} clave={ITEMS[a].clave} sugerida={a === sugerida} onClick={() => alElegir(a)} />
      ))}
    </div>
  </>
);
