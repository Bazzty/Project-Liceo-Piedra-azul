import React, { useState } from 'react';
import { reactivarEstudiante } from '@/api';
import { anonimizarEstudiante, listarEstudiantes, type EstudianteDelServidor } from '@/api/servidor';
import { Hoja } from '@/features/docente/components/Hoja';

const nombreCompleto = (e: EstudianteDelServidor) => `${e.nombre}${e.inicial_apellido ? ` ${e.inicial_apellido}.` : ''}`;

/**
 * Confirmación para borrar los datos de un niño (petición de su apoderado): explica qué se borra y pide la contraseña.
 * No se puede deshacer.
 */
const BorrarDatos: React.FC<{ estudiante: EstudianteDelServidor; alTerminar: (borrado: boolean) => void }> = ({ estudiante, alTerminar }) => {
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);
  const idClave = `clave-borrar-${estudiante.id}`;

  const borrar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    setBorrando(true);
    try {
      await anonimizarEstudiante(estudiante.id, clave);
      alTerminar(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron borrar los datos.');
      setBorrando(false);
    }
  };

  return (
    <form onSubmit={(ev) => void borrar(ev)} className="mt-2 flex flex-col gap-2 rounded-control border border-statusDanger bg-statusDanger-bg p-3">
      <p className="text-sm text-primary">
        Se borran para siempre el nombre, el avance, los dibujos, el registro de conducta, las monedas, el tablero y el código de{' '}
        <strong>{nombreCompleto(estudiante)}</strong>. Úsalo cuando el apoderado lo pida. <strong>No se puede deshacer.</strong>
      </p>
      <label htmlFor={idClave} className="text-xs font-semibold text-secondary">
        Escribe tu contraseña para confirmar
      </label>
      <input
        id={idClave}
        type="password"
        autoComplete="current-password"
        value={clave}
        onChange={(e) => setClave(e.target.value)}
        required
        className="min-h-11 rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary"
      />
      {error && <p role="alert" className="text-sm font-semibold text-statusDanger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={borrando || clave === ''}
          className="min-h-10 rounded-control bg-statusDanger px-3 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
        >
          {borrando ? 'Borrando…' : 'Borrar para siempre'}
        </button>
        <button
          type="button"
          onClick={() => alTerminar(false)}
          className="min-h-10 rounded-control border border-borderStrong px-3 text-sm font-semibold text-primary cursor-pointer"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
};

/**
 * Estudiantes dados de baja del curso: se pueden volver a activar, y el admin puede borrar sus datos a petición del
 * apoderado. Se cargan solo al abrir la lista.
 */
export const EstudiantesDeBaja: React.FC<{ cursoId: string | null; puedeReactivar: boolean; puedeBorrarDatos?: boolean }> = ({
  cursoId,
  puedeReactivar,
  puedeBorrarDatos = false,
}) => {
  const [abierto, setAbierto] = useState(false);
  const [lista, setLista] = useState<EstudianteDelServidor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [borrandoId, setBorrandoId] = useState<string | null>(null);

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

  const alTerminarBorrado = (e: EstudianteDelServidor, borrado: boolean) => {
    setBorrandoId(null);
    if (!borrado) return;
    setLista((l) => l?.filter((x) => x.id !== e.id) ?? null);
    setAviso(`Se borraron los datos de ${e.nombre}.`);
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
                <li key={e.id} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-base font-semibold text-primary">{nombreCompleto(e)}</span>
                    <span className="flex flex-wrap gap-2">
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
                      {puedeBorrarDatos && borrandoId !== e.id && (
                        <button
                          type="button"
                          onClick={() => setBorrandoId(e.id)}
                          className="min-h-10 rounded-control border border-statusDanger px-3 text-sm font-semibold text-statusDanger cursor-pointer"
                          aria-label={`Borrar los datos de ${e.nombre}`}
                        >
                          Borrar datos
                        </button>
                      )}
                    </span>
                  </div>
                  {borrandoId === e.id && <BorrarDatos estudiante={e} alTerminar={(borrado) => alTerminarBorrado(e, borrado)} />}
                </li>
              ))}
            </ul>
          )}
        </Hoja>
      )}
    </div>
  );
};
