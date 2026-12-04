import React from 'react';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import { OsitoCuerpo } from '@/shared/components/OsitoCuerpo';
import type { LookOsito } from '@/types';
import '@/styles/osito.css';

interface OsitoFiguraProps {
  look: LookOsito;
  /** Ancho de la cabeza (CSS); el osito entero mide 1,56 veces eso de alto. */
  tamano?: string;
  /** Texto para el lector de pantalla; sin él, la figura es decorativa. */
  etiqueta?: string;
}

/** El osito de cuerpo entero, quieto y contento, con el color y la ropa que se le pasan. Para mostrar cómo queda. */
export const OsitoFigura: React.FC<OsitoFiguraProps> = ({ look, tamano, etiqueta }) => (
  <div
    className="osito-figura"
    style={tamano ? ({ '--osito-b': tamano } as React.CSSProperties) : undefined}
    {...(etiqueta ? { role: 'img', 'aria-label': etiqueta } : { 'aria-hidden': true })}
  >
    <div className="osito-acc">
      <OsitoCuerpo look={look} />
      <div className="osito-cabeza">
        <OsoCabeza boca="HAPPY" look={look} />
      </div>
    </div>
  </div>
);
