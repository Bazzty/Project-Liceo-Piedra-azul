import React from 'react';
import type { EmocionCalma } from '@/types';

const COLOR: Record<EmocionCalma, string> = {
  enojado: '#f2a99a',
  triste: '#a9c6ee',
  asustado: '#d4c3ec',
  cansado: '#c5d3c9',
  nervioso: '#f6d6a3',
  bien: '#ffe9a8',
};

const TRAZO = '#2a3a46';

/** Una carita para cada emoción, dibujada a mano en SVG: se entiende sin leer. Decorativa (el botón lleva el nombre). */
export const CaraEmocion: React.FC<{ emocion: EmocionCalma; className?: string }> = ({ emocion, className = 'w-20 h-20 sm:w-24 sm:h-24' }) => {
  const ojo = (cx: number) => <circle cx={cx} cy={42} r={4.5} fill={TRAZO} />;
  const lineas = { stroke: TRAZO, strokeWidth: 3.5, strokeLinecap: 'round' as const, fill: 'none' };
  let cara: React.ReactNode;
  switch (emocion) {
    case 'enojado':
      cara = (
        <>
          <path d="M26 33 L42 40 M74 33 L58 40" {...lineas} />
          {ojo(36)}
          {ojo(64)}
          <path d="M36 72 Q50 60 64 72" {...lineas} />
        </>
      );
      break;
    case 'triste':
      cara = (
        <>
          <path d="M28 36 L42 31 M72 36 L58 31" {...lineas} />
          {ojo(36)}
          {ojo(64)}
          <path d="M37 72 Q50 62 63 72" {...lineas} />
          <path d="M66 52 Q70 60 66 64 Q62 60 66 52Z" fill="#6fa6e8" />
        </>
      );
      break;
    case 'asustado':
      cara = (
        <>
          <path d="M27 28 Q36 22 44 28 M56 28 Q64 22 73 28" {...lineas} />
          <circle cx={36} cy={42} r={8} fill="#fff" stroke={TRAZO} strokeWidth={3} />
          <circle cx={64} cy={42} r={8} fill="#fff" stroke={TRAZO} strokeWidth={3} />
          <circle cx={36} cy={43} r={3} fill={TRAZO} />
          <circle cx={64} cy={43} r={3} fill={TRAZO} />
          <ellipse cx={50} cy={70} rx={6} ry={8} fill={TRAZO} />
        </>
      );
      break;
    case 'cansado':
      cara = (
        <>
          <path d="M28 44 Q36 50 44 44 M56 44 Q64 50 72 44" {...lineas} />
          <ellipse cx={50} cy={68} rx={6} ry={5} fill={TRAZO} />
          <text x={72} y={26} fontSize={16} fontWeight={800} fill={TRAZO}>z</text>
        </>
      );
      break;
    case 'nervioso':
      cara = (
        <>
          {ojo(36)}
          {ojo(64)}
          <path d="M32 68 Q38 62 44 68 T56 68 T68 68" {...lineas} />
          <path d="M80 28 Q84 36 80 40 Q76 36 80 28Z" fill="#6fa6e8" />
        </>
      );
      break;
    case 'bien':
      cara = (
        <>
          {ojo(36)}
          {ojo(64)}
          <path d="M33 62 Q50 80 67 62" {...lineas} />
        </>
      );
      break;
  }
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      <circle cx={50} cy={50} r={46} fill={COLOR[emocion]} stroke={TRAZO} strokeWidth={3} />
      {cara}
    </svg>
  );
};
