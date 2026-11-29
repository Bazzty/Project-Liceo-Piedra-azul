import React, { useState } from 'react';
import { reactivarEstudiante } from '@/api';
import { listarEstudiantes, type EstudianteDelServidor } from '@/api/servidor';
import { Hoja } from '@/features/docente/components/Hoja';

/** Estudiantes dados de baja del curso: se pueden volver a activar. Se cargan solo al abrir la lista. */
export const EstudiantesDeBaja: React.FC<{ cursoId: string | null; puedeReactivar: boolean }> = ({ cursoId, puedeReactivar }) => {
  const [abierto, setAbierto] = useState(false);
  const [lista, setLista] = useState<EstudianteDelServidor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = async () => {
    setError(null);
    try {
      setLista(await listarEstudiantes({ ...(cursoId ? { cursoId } : {}), estado: 'bajas' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la lista.');
    }
  };

  const alternar = () => {
    if (!abierto) void cargar();
    setAbierto(!abierto);
  };

  const reactivar = async (e: EstudianteDelServidor) => {
    setError(null);
    try {
      await reactivarEstudiante(e.id, cursoId);
      setLista((l) => l?.filter((x) => x.id !== e.id) ?? null);
      setAviso(`${e.nombre} volvió al curso.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reactivar.');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={alternar}
        aria-expanded={abierto}
        className="self-start inline-flex min-h-9 items-center text-sm font-medium text-brand hover:text-brand-hover cursor-pointer"
      >
        {abierto ? 'Ocultar estudiantes dados de baja' : 'Ver estudiantes dados de baja'}
      </button>
      {aviso && <p role="status" className="text-sm font-semibold text-statusOk">{aviso}</p>}
      {abierto && (
        <Hoja aria-label="Estudiantes dados de baja">
          {error && <p role="alert" className="text-sm font-semibold text-statusDanger">{error}</p>}
          {lista === null && !error && <p className="text-sm text-secondary">Cargando…</p>}
          {lista?.length === 0 && <p className="text-sm text-secondary">No hay estudiantes dados de baja en este curso.</p>}
          {lista && lista.length > 0 && (
            <ul className="flex flex-col divide-y divide-borderCustom">
              {lista.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-base font-semibold text-primary">
                    {e.nombre} {e.inicial_apellido ? `${e.inicial_apellido}.` : ''}
                  </span>
                  {puedeReactivar && (
                    <button
                      type="button"
                      onClick={() => void reactivar(e)}
                      className="min-h-10 rounded-control border border-borderStrong px-3 text-sm font-semibold text-primary hover:border-brand cursor-pointer"
                      aria-label={`Reactivar a ${e.nombre}`}
                    >
                      Reactivar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Hoja>
      )}
    </div>
  );
};
