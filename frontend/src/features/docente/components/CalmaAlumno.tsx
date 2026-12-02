import React, { useState } from 'react';
import { Leaf } from 'lucide-react';
import { guardarAjustesEstudiante } from '@/api';
import type { ActividadDeCalmaId, ConfigDeCalma } from '@/api/servidor';
import { Hoja } from '@/features/docente/components/Hoja';
import { ACTIVIDADES_CALMA, calmaParaGuardar } from '@/features/docente/components/calma';
import type { Alumno } from '@/types';

type ConCalma = Alumno & { calma?: ConfigDeCalma | null };

/** Zona de calma de un niño: qué actividades ve y cuál se le sugiere primero. Se guarda en el servidor al cambiar. */
export const CalmaAlumno: React.FC<{ alumno: Alumno }> = ({ alumno }) => {
  const config = (alumno as ConCalma).calma ?? null;
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const marcadas = config?.actividades ?? ACTIVIDADES_CALMA.map((a) => a.id);
  const sugerida = config?.sugerida ?? null;
  const alumnoId = alumno.id;
  if (!alumnoId) return null;

  const guardar = async (calma: ConfigDeCalma | null) => {
    setError(null);
    setAviso(null);
    setGuardando(true);
    try {
      await guardarAjustesEstudiante(alumnoId, { calma } as Partial<Alumno>);
      setAviso('Guardado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la zona de calma.');
    } finally {
      setGuardando(false);
    }
  };

  const alternar = (id: ActividadDeCalmaId, activa: boolean) => {
    const siguientes = ACTIVIDADES_CALMA.map((a) => a.id).filter((x) => (x === id ? activa : marcadas.includes(x)));
    if (siguientes.length === 0) {
      setAviso(null);
      setError('Deja al menos una actividad marcada.');
      return;
    }
    void guardar(calmaParaGuardar(siguientes, sugerida));
  };

  return (
    <Hoja aria-label="Zona de calma">
      <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
        <Leaf className="w-5 h-5 text-brand" aria-hidden /> Zona de calma
      </h2>
      <p className="text-xs text-secondary">Elige qué actividades de calma ve {alumno.nombre}. Debe quedar al menos una.</p>
      <fieldset className="mt-3 flex flex-col gap-2" disabled={guardando}>
        <legend className="sr-only">Actividades de calma</legend>
        {ACTIVIDADES_CALMA.map((a) => (
          <label key={a.id} className="flex items-center gap-3 min-h-11 cursor-pointer">
            <input
              type="checkbox"
              checked={marcadas.includes(a.id)}
              onChange={(e) => alternar(a.id, e.target.checked)}
              className="w-5 h-5 accent-[var(--brand)]"
            />
            <span className="text-sm font-semibold text-primary">{a.nombre}</span>
          </label>
        ))}
      </fieldset>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="calma-sugerida" className="text-xs font-semibold text-secondary">Sugerir primero</label>
          <select
            id="calma-sugerida"
            value={sugerida ?? ''}
            disabled={guardando}
            onChange={(e) => void guardar(calmaParaGuardar(marcadas, (e.target.value || null) as ActividadDeCalmaId | null))}
            className="min-h-11 rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary"
          >
            <option value="">Ninguna</option>
            {ACTIVIDADES_CALMA.filter((a) => marcadas.includes(a.id)).map((a) => (
              <option key={a.id} value={a.id}>{a.nombre}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={guardando || config === null}
          onClick={() => void guardar(null)}
          className="min-h-11 rounded-control border border-borderStrong bg-surface px-4 text-sm font-semibold text-primary disabled:opacity-50"
        >
          Usar todas
        </button>
      </div>
      {aviso && <p role="status" className="mt-2 text-sm font-semibold text-statusOk">{aviso}</p>}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}
    </Hoja>
  );
};
