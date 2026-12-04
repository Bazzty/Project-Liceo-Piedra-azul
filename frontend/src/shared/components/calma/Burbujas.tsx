import React, { useEffect, useRef, useState } from 'react';
import { sonarBurbuja } from '@/shared/audio/sonidos';

const COLORES_BURBUJA = ['bg-white/30', 'bg-sky-200/40', 'bg-teal-200/40', 'bg-violet-200/35'];
const POSICIONES = [
  { x: 8, y: 12, t: 'w-24 h-24' },
  { x: 38, y: 6, t: 'w-32 h-32' },
  { x: 70, y: 14, t: 'w-24 h-24' },
  { x: 22, y: 42, t: 'w-28 h-28' },
  { x: 56, y: 40, t: 'w-24 h-24' },
  { x: 80, y: 46, t: 'w-28 h-28' },
  { x: 6, y: 68, t: 'w-28 h-28' },
  { x: 42, y: 70, t: 'w-24 h-24' },
  { x: 72, y: 72, t: 'w-28 h-28' },
];

/** Burbujas que flotan despacio. Se tocan para reventarlas con un sonido suave; luego aparece otra. */
export const Burbujas: React.FC = () => {
  const [reventadas, setReventadas] = useState<number[]>([]);
  const temporizadores = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const lista = temporizadores.current;
    return () => lista.forEach(clearTimeout);
  }, []);

  const reventar = (i: number) => {
    if (reventadas.includes(i)) return;
    sonarBurbuja();
    setReventadas((r) => [...r, i]);
    temporizadores.current.push(setTimeout(() => setReventadas((r) => r.filter((n) => n !== i)), 2200));
  };

  return (
    <div className="relative w-full flex-1 min-h-[22rem]" aria-label="Burbujas para tocar">
      {POSICIONES.map((p, i) => (
        <button
          key={i}
          type="button"
          onClick={() => reventar(i)}
          aria-label="Burbuja"
          className={`absolute ${p.t} rounded-full border-2 border-white/60 cursor-pointer transition-all duration-500 animate-flotar ${COLORES_BURBUJA[i % COLORES_BURBUJA.length]} ${
            reventadas.includes(i) ? 'scale-150 opacity-0 pointer-events-none' : 'hover:scale-105 active:scale-90'
          }`}
          style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${(i % 5) * -1.1}s`, animationDuration: `${7 + (i % 4)}s`, ...(reventadas.includes(i) ? { animation: 'none' } : {}) }}
        >
          <span className="absolute top-[14%] left-[20%] w-[22%] h-[22%] rounded-full bg-white/70" aria-hidden />
        </button>
      ))}
    </div>
  );
};
