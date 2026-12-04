import React from 'react';
import type { LookOsito } from '@/types';

/* ============================================================
   Ropa del osito, dibujada en las mismas coordenadas que su cuerpo
   (viewBox 300 x 280) y su cabeza (caja cuadrada de 300 x 300).
   Cada prenda va dentro del grupo de la parte que viste, así se
   mueve sola cuando el osito camina, saluda o baila.
   ============================================================ */

const LINEA = '#3d5088';
const ESTRELLA = 'M150 104l6.5 13.2 14.5 2.1-10.5 10.2 2.5 14.5-13-6.8-13 6.8 2.5-14.5-10.5-10.2 14.5-2.1z';

const COLOR_POLERA = { estrella: '#FFD166', rayas: '#FFFFFF' } as const;

/** Zapatilla de un pie (cx = centro del pie: 110 el izquierdo, 190 el derecho). Reemplaza al pie. */
export const Zapatilla: React.FC<{ tipo: NonNullable<LookOsito['zapatillas']>; cx: number }> = ({ tipo, cx }) => {
  const color = tipo === 'roja' ? '#E63946' : '#2F80ED';
  return (
    <g data-prenda={`zapatilla-${tipo}`}>
      <ellipse cx={cx} cy={255} rx={32} ry={16} fill={color} stroke={LINEA} strokeWidth={4} />
      {tipo === 'azul' && <rect x={cx - 18} y={244} width={36} height={7} rx={3} fill="#FFD166" />}
      {tipo === 'roja' && (
        <>
          <circle cx={cx - 6} cy={248} r={2.6} fill="#FFFFFF" />
          <circle cx={cx + 6} cy={248} r={2.6} fill="#FFFFFF" />
        </>
      )}
      <path d={`M${cx - 30} 260 Q${cx} 274 ${cx + 30} 260`} fill="none" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" />
    </g>
  );
};

/** Polera sobre el torso. Va dentro del recorte del torso (clipPath) y encima de la guatita. */
export const PoleraTorso: React.FC<{ tipo: NonNullable<LookOsito['polera']>; clipId: string }> = ({ tipo, clipId }) => (
  <g data-prenda={`polera-${tipo}`}>
    <g clipPath={`url(#${clipId})`}>
      <path d="M60 60 H122 Q150 84 178 60 H240 V182 H60Z" fill={COLOR_POLERA[tipo]} />
      {tipo === 'estrella' && <path d={ESTRELLA} fill="#F08A24" stroke={LINEA} strokeWidth={2} />}
      {tipo === 'rayas' && [78, 100, 122, 144, 166].map((y) => <rect key={y} x={60} y={y} width={180} height={9} fill="#5B8DEF" />)}
    </g>
    <path d="M122 60 Q150 84 178 60" fill="none" stroke={LINEA} strokeWidth={3} />
  </g>
);

/** Manga de la polera, dentro del grupo del brazo (x = borde izquierdo del brazo: 54 o 214). */
export const Manga: React.FC<{ tipo: NonNullable<LookOsito['polera']>; x: number }> = ({ tipo, x }) => (
  <rect x={x} y={92} width={32} height={32} rx={14} fill={COLOR_POLERA[tipo]} stroke={LINEA} strokeWidth={4} />
);

/** Gorro y lentes, encima de la cabeza. Se dibuja sobre la caja cuadrada de OsoCabeza. */
export const RopaCabeza: React.FC<{ look: LookOsito }> = ({ look }) => {
  if (!look.gorro && !look.lentes) return null;
  return (
    <svg viewBox="0 0 300 300" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" aria-hidden="true">
      {look.gorro === 'lana' && (
        <g data-prenda="gorro-lana">
          <path d="M86 110 Q88 46 150 44 Q212 46 214 110Z" fill="#E4572E" stroke={LINEA} strokeWidth={4} />
          <rect x={80} y={96} width={140} height={22} rx={11} fill="#F7B267" stroke={LINEA} strokeWidth={4} />
          <circle cx={150} cy={40} r={13} fill="#FFFFFF" stroke={LINEA} strokeWidth={4} />
        </g>
      )}
      {look.gorro === 'gorra' && (
        <g data-prenda="gorro-gorra">
          <path d="M92 104 Q94 50 150 48 Q206 50 208 104Z" fill="#2F80ED" stroke={LINEA} strokeWidth={4} />
          <path d="M150 50 V104" stroke="#1C5DB8" strokeWidth={3} />
          <ellipse cx={150} cy={108} rx={74} ry={13} fill="#1C5DB8" stroke={LINEA} strokeWidth={4} />
          <circle cx={150} cy={50} r={5} fill="#1C5DB8" />
        </g>
      )}
      {look.lentes === 'redondos' && (
        <g data-prenda="lentes-redondos">
          <circle cx={107} cy={161} r={25} fill="#FFFFFF" fillOpacity={0.18} stroke="#263962" strokeWidth={6} />
          <circle cx={193} cy={161} r={25} fill="#FFFFFF" fillOpacity={0.18} stroke="#263962" strokeWidth={6} />
          <path d="M132 158 Q150 148 168 158" fill="none" stroke="#263962" strokeWidth={6} />
        </g>
      )}
      {look.lentes === 'estrella' && (
        <g data-prenda="lentes-estrella" fill="#FFD166" fillOpacity={0.55} stroke="#F08A24" strokeWidth={5} strokeLinejoin="round">
          <polygon points="107,133 116,150 136,153 122,166 125,186 107,177 89,186 92,166 78,153 98,150" />
          <polygon points="193,133 202,150 222,153 208,166 211,186 193,177 175,186 178,166 164,153 184,150" />
          <path d="M136 156 Q150 149 164 156" fill="none" />
        </g>
      )}
    </svg>
  );
};
