import React from 'react';
import { unirTemas, useTemas } from '@/api/temas';
import type { Tema } from '@/types';

export const MAX_TEMAS = 3;

interface Props {
  /** Ids de los temas elegidos. */
  value: string[];
  onChange: (ids: string[]) => void;
  /** Temas que ya tenía el cuento: se muestran aunque el servidor no responda. */
  conocidos?: Tema[];
  disabled?: boolean;
  /** Prefijo para los ids de los campos, si hay dos selectores en la misma pantalla. */
  idBase?: string;
}

/** Elegir de 0 a 3 temas con casillas (se usa el teclado y el lector de pantalla igual que cualquier grupo de casillas). */
export const SelectorDeTemas: React.FC<Props> = ({ value, onChange, conocidos = [], disabled = false, idBase = 'tema' }) => {
  const temas = unirTemas(useTemas(), conocidos);
  const lleno = value.length >= MAX_TEMAS;

  const alternar = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <fieldset className="border-0 p-0 m-0 flex flex-col gap-2" aria-describedby={`${idBase}-ayuda`}>
      <legend className="text-sm font-bold text-primary mb-1.5">Temas (opcional)</legend>
      {temas.length === 0 ? (
        <p className="text-xs font-semibold text-secondary">Los temas no están disponibles ahora. Puedes guardar sin ellos y agregarlos después.</p>
      ) : (
        <ul className="flex flex-wrap gap-2 list-none p-0 m-0">
          {temas.map((t) => {
            const activo = value.includes(t.id);
            const bloqueado = disabled || (lleno && !activo);
            return (
              <li key={t.id}>
                <label
                  className={`inline-flex items-center gap-2 min-h-10 rounded-control border px-3 text-sm font-semibold ${
                    bloqueado ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  } ${activo ? 'border-brand bg-brand/10 text-brand' : 'border-borderStrong text-primary'}`}
                >
                  <input
                    type="checkbox"
                    checked={activo}
                    disabled={bloqueado}
                    onChange={() => alternar(t.id)}
                    className="w-4 h-4 accent-[var(--brand)]"
                  />
                  {t.nombre}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <span id={`${idBase}-ayuda`} className="text-xs font-semibold text-secondary">
        Elige hasta {MAX_TEMAS} para encontrarlo después. {value.length > 0 ? `Elegidos: ${value.length} de ${MAX_TEMAS}.` : ''}
      </span>
    </fieldset>
  );
};
