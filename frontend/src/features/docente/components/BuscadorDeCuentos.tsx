import React from 'react';
import { Search } from 'lucide-react';
import { unirTemas, useTemas } from '@/api/temas';
import type { Tema } from '@/types';
import type { FiltroDeCuentos, FiltroDeTipo } from '@/features/docente/components/filtrarCuentos';

const CAMPO = 'min-h-11 w-full rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary';

interface Props {
  filtro: FiltroDeCuentos;
  onChange: (f: FiltroDeCuentos) => void;
  /** Temas que usan los cuentos de la lista (se suman a los del servidor). */
  conocidos?: Tema[];
  /** Mostrar el filtro de tipo (Cuentos / Actividades). */
  conTipo?: boolean;
  /** Para distinguir dos buscadores en la misma pantalla. */
  idBase: string;
  etiquetaBusqueda?: string;
  /** Cuántos resultados hay (se anuncia a los lectores de pantalla). */
  resultados?: number;
}

/** Buscar por título, autora o texto, y filtrar por tema (y por tipo). Todo se filtra en el navegador. */
export const BuscadorDeCuentos: React.FC<Props> = ({ filtro, onChange, conocidos = [], conTipo = false, idBase, etiquetaBusqueda = 'Buscar', resultados }) => {
  const temas = unirTemas(useTemas(), conocidos);
  const cambiar = (parcial: Partial<FiltroDeCuentos>) => onChange({ ...filtro, ...parcial });

  return (
    <div role="search" aria-label="Búsqueda y filtros" className="mb-3 flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1 flex-[2_1_14rem]">
        <label htmlFor={`${idBase}-buscar`} className="text-xs font-semibold text-secondary">
          {etiquetaBusqueda}
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-secondary" aria-hidden />
          <input
            id={`${idBase}-buscar`}
            type="search"
            value={filtro.texto}
            onChange={(e) => cambiar({ texto: e.target.value })}
            // Buscar a veces está dentro de un formulario: Enter no debe enviarlo
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            placeholder="Título, autora o texto"
            className={`${CAMPO} pl-9`}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1 flex-[1_1_10rem]">
        <label htmlFor={`${idBase}-tema`} className="text-xs font-semibold text-secondary">
          Tema
        </label>
        <select id={`${idBase}-tema`} value={filtro.temaId} onChange={(e) => cambiar({ temaId: e.target.value })} className={CAMPO}>
          <option value="">Todos los temas</option>
          {temas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      </div>
      {conTipo && (
        <div className="flex flex-col gap-1 flex-[1_1_10rem]">
          <label htmlFor={`${idBase}-tipo`} className="text-xs font-semibold text-secondary">
            Tipo
          </label>
          <select id={`${idBase}-tipo`} value={filtro.tipo} onChange={(e) => cambiar({ tipo: e.target.value as FiltroDeTipo })} className={CAMPO}>
            <option value="todos">Cuentos y actividades</option>
            <option value="cuento">Cuentos</option>
            <option value="actividad">Actividades</option>
          </select>
        </div>
      )}
      {resultados !== undefined && (
        <p role="status" className="sr-only">
          {resultados === 1 ? '1 resultado' : `${resultados} resultados`}
        </p>
      )}
    </div>
  );
};
