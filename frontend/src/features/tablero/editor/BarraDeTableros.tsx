import React from 'react';
import { Palette, RotateCcw, Undo2, Volume2 } from 'lucide-react';
import type { Destino } from '@/features/tablero/editor/useTableroEditable';
import { Button } from '@/shared/ui';
import type { Alumno } from '@/types';

const claveDestino = (d: Destino) => (d.tipo === 'plantilla' ? 'plantilla' : `alumno:${d.alumnoId}`);

interface Props {
  destino: Destino;
  /** Solo administración puede editar la plantilla. */
  puedeEditarPlantilla: boolean;
  alumnos: Alumno[];
  nombreAlumno: string;
  copiaPropia: boolean;
  hayDeshacer: boolean;
  alCambiarDestino: (clave: string) => void;
  alRestablecerNino: () => void;
  alCategorias: () => void;
  alDeshacer: () => void;
  /** Cuántas palabras y carpetas de este tablero aún no tienen audio con la voz del proyecto. */
  faltanAudios: number;
  generandoAudios: boolean;
  alGenerarAudios: () => void;
}

/** Elegir qué tablero se edita y las acciones sobre el tablero de un niño y sus categorías. */
export const BarraDeTableros: React.FC<Props> = (p) => {
  const esPlantilla = p.destino.tipo === 'plantilla';

  const explicacion = esPlantilla
    ? 'Los cambios a la plantilla general los reciben los niños que aún no tienen tablero propio.'
    : p.copiaPropia
      ? `${p.nombreAlumno} tiene su propio tablero: lo que cambies aquí solo lo ve él o ella.`
      : `${p.nombreAlumno} usa la plantilla general. Al hacer el primer cambio se le crea su propio tablero.`;

  return (
    <section aria-label="Qué tablero editar" className="bg-surface border border-borderCustom rounded-card px-5 py-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1 min-w-0 grow sm:grow-0">
          <label htmlFor="destino-tablero" className="text-sm font-semibold text-primary">
            ¿Qué tablero quieres editar?
          </label>
          <select id="destino-tablero" value={claveDestino(p.destino)} onChange={(e) => p.alCambiarDestino(e.target.value)} className="min-h-12 rounded-control border border-borderStrong bg-surface px-3 text-base text-primary sm:min-w-72">
            {p.puedeEditarPlantilla && (
              <optgroup label="Plantilla">
                <option value="plantilla">Plantilla general (la que ven los niños sin tablero propio)</option>
              </optgroup>
            )}
            <optgroup label="Tablero de cada niño">
              {p.alumnos.map((a) => (
                <option key={a.id} value={`alumno:${a.id}`}>
                  {`${a.nombre} ${a.apellido}`.trim()}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        <p className="text-sm text-secondary grow min-w-60">{explicacion}</p>
      </div>

      <div role="group" aria-label="Acciones sobre el tablero" className="flex flex-wrap gap-2">
        {!esPlantilla && p.copiaPropia && (
          <Button variant="secondary" size="sm" onClick={p.alRestablecerNino}>
            <RotateCcw className="w-4 h-4" aria-hidden /> Volver a la plantilla
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={p.alCategorias}>
          <Palette className="w-4 h-4" aria-hidden /> Categorías
        </Button>
        <Button variant="secondary" size="sm" onClick={p.alGenerarAudios} disabled={p.faltanAudios === 0 || p.generandoAudios}>
          <Volume2 className="w-4 h-4" aria-hidden /> {p.generandoAudios ? 'Generando audios…' : `Generar audios que faltan (${p.faltanAudios})`}
        </Button>
        <Button variant="secondary" size="sm" onClick={p.alDeshacer} disabled={!p.hayDeshacer}>
          <Undo2 className="w-4 h-4" aria-hidden /> Deshacer
        </Button>
      </div>
    </section>
  );
};
