import React, { useId } from 'react';
import { COLORES_OSITO } from '@/shared/config/osito';
import { Manga, PoleraTorso, Zapatilla } from '@/shared/components/RopaOsito';
import type { LookOsito } from '@/types';

const LINEA = '#3d5088';
const PATA = '#7d77b8';

/**
 * Cuerpo del osito (piernas, torso y brazos) con su color y su ropa.
 * Las clases osito-pierna-* y osito-brazo-* son las que anima osito.css.
 */
export const OsitoCuerpo: React.FC<{ look: LookOsito }> = ({ look }) => {
  const clipId = `osito-torso-${useId().replace(/:/g, '')}`;
  const { cuerpo, brillo } = COLORES_OSITO[look.color] ?? COLORES_OSITO.celeste;

  const pierna = (lado: 'izq' | 'der', x: number, cx: number) => (
    <g className={`osito-pierna osito-pierna-${lado}`}>
      <rect x={x} y={184} width={36} height={62} rx={17} fill={cuerpo} stroke={LINEA} strokeWidth={4} />
      {look.zapatillas ? (
        <Zapatilla tipo={look.zapatillas} cx={cx} />
      ) : (
        <>
          <ellipse cx={cx} cy={256} rx={29} ry={14} fill={PATA} stroke={LINEA} strokeWidth={4} />
          <ellipse cx={cx} cy={259} rx={12} ry={6} fill="#f2879b" />
        </>
      )}
    </g>
  );

  const brazo = (lado: 'izq' | 'der', x: number, cx: number) => (
    <g className={`osito-brazo osito-brazo-${lado}`}>
      <rect x={x} y={92} width={32} height={78} rx={16} fill={cuerpo} stroke={LINEA} strokeWidth={4} />
      <circle cx={cx} cy={166} r={16} fill={PATA} stroke={LINEA} strokeWidth={4} />
      {look.polera && <Manga tipo={look.polera} x={x} />}
    </g>
  );

  return (
    <svg className="osito-cuerpo" viewBox="0 0 300 280" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <ellipse cx="150" cy="125" rx="82" ry="90" />
        </clipPath>
      </defs>

      {pierna('izq', 94, 110)}
      {pierna('der', 170, 190)}

      {/* torso */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="60" y="30" width="180" height="200" fill={PATA} />
        <ellipse cx="150" cy="105" rx="96" ry="96" fill={cuerpo} />
        <ellipse cx="108" cy="70" rx="30" ry="16" fill={brillo} opacity="0.7" transform="rotate(-25 108 70)" />
      </g>
      <ellipse cx="150" cy="125" rx="82" ry="90" fill="none" stroke={LINEA} strokeWidth="4" />
      <ellipse cx="150" cy="140" rx="46" ry="54" fill="#fbe4bd" stroke="#8e4b6a" strokeWidth="3" />
      {look.polera && <PoleraTorso tipo={look.polera} clipId={clipId} />}

      {brazo('izq', 54, 70)}
      {brazo('der', 214, 230)}
    </svg>
  );
};
