import React, { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { PictoImg } from '@/features/docente/components/widgets';
import { SelectorPictograma } from '@/features/tablero/editor/SelectorPictograma';
import { Button, Modal } from '@/shared/ui';
import type { Pictograma } from '@/types';

interface Props {
  palabra: string;
  /** Dibujo actual de la palabra (sin él, se muestra un «+» para buscar o subir uno). */
  url?: string;
  /** Un dibujo nuevo, o undefined si la docente lo quita. La palabra de la actividad no cambia. */
  alCambiar: (url: string | undefined) => void;
}

const CAMPO = 'w-full min-h-12 rounded-control border border-borderStrong bg-surface px-3 text-base text-primary';

/** Panel para elegir el dibujo de una palabra. Se monta al abrirse; el dibujo vive en quien lo usa, así no se pierde al reabrir. */
const PanelDeDibujo: React.FC<Props & { alCerrar: () => void }> = ({ palabra, url, alCambiar, alCerrar }) => {
  const id = useId();
  const [consulta, setConsulta] = useState(palabra);
  const elegido: Pictograma | undefined = url ? { palabra, categoria: 'propias', imagenUrl: url, esFotoReal: false } : undefined;

  return (
    <Modal isOpen onClose={alCerrar} title={`Dibujo de «${palabra}»`} size="lg">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-consulta`} className="text-sm font-semibold text-primary">Buscar con otra palabra</label>
          <p className="text-xs text-secondary">La palabra de la actividad sigue siendo «{palabra}»; esto solo cambia la búsqueda del dibujo.</p>
          <input id={`${id}-consulta`} data-autofoco value={consulta} onChange={(e) => setConsulta(e.target.value)} maxLength={30} className={CAMPO} />
        </div>
        <SelectorPictograma
          consulta={consulta}
          elegido={elegido}
          alElegir={(p) => {
            alCambiar(p.imagenUrl);
            alCerrar();
          }}
        />
        <div className="flex flex-wrap justify-between gap-3 pt-2 border-t border-borderCustom">
          <Button
            type="button"
            variant="secondary"
            disabled={!url}
            onClick={() => {
              alCambiar(undefined);
              alCerrar();
            }}
          >
            Quitar dibujo
          </Button>
          <Button type="button" variant="ghost" onClick={alCerrar}>Cerrar</Button>
        </div>
      </div>
    </Modal>
  );
};

/** Tarjeta de una palabra de la actividad: toda ella es un botón que abre el panel para cambiar, buscar o subir su dibujo. */
export const PalabraConDibujo: React.FC<Props> = (props) => {
  const { palabra, url } = props;
  const [abierto, setAbierto] = useState(false);
  return (
    <li className="flex flex-col items-center gap-1 w-24">
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label={`Cambiar dibujo de ${palabra}`}
        className="min-w-12 min-h-12 w-20 flex flex-col items-center gap-1 rounded-control border-2 border-transparent hover:border-brand p-1 cursor-pointer"
      >
        {url ? (
          <PictoImg src={url} alt={palabra} className="w-16 h-16" />
        ) : (
          <span className="w-16 h-16 rounded-control border-2 border-dashed border-borderStrong flex items-center justify-center text-secondary">
            <Plus className="w-6 h-6" aria-hidden />
          </span>
        )}
        <span className={`text-xs font-bold ${url ? 'text-primary' : 'text-statusDanger'}`}>{palabra}</span>
      </button>
      {!url && <span className="text-[0.7rem] text-center text-secondary">Toca para buscar o subir un dibujo</span>}
      {abierto && <PanelDeDibujo {...props} alCerrar={() => setAbierto(false)} />}
    </li>
  );
};
