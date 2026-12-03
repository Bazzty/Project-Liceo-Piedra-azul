import React, { useState } from 'react';
import { Palette } from 'lucide-react';
import { mensajeDeError, useDibujosDeEstudiante, type DibujoDelServidor } from '@/api/docenteServidor';
import { Hoja } from '@/features/docente/components/Hoja';
import { Modal } from '@/shared/ui/Modal';

const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });

/** Galería de los dibujos que el niño hizo en la zona de calma. */
export const DibujosAlumno: React.FC<{ alumnoId: string; nombre: string }> = ({ alumnoId, nombre }) => {
  const consulta = useDibujosDeEstudiante(alumnoId);
  const lista = consulta.data?.pages.flat();
  const [abierto, setAbierto] = useState<DibujoDelServidor | null>(null);
  const alt = (d: DibujoDelServidor) => `Dibujo de ${nombre} del ${fechaLarga(d.creado)}`;

  return (
    <Hoja aria-label="Dibujos del niño">
      <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
        <Palette className="w-5 h-5 text-brand" aria-hidden /> Dibujos de {nombre}
      </h2>
      {consulta.isPending && <p role="status" className="mt-2 text-sm text-secondary">Cargando dibujos…</p>}
      {consulta.error && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm font-semibold text-statusDanger">
          {mensajeDeError(consulta.error, 'No se pudieron cargar los dibujos.')}
          <button type="button" onClick={() => void consulta.refetch()} className="min-h-11 rounded-control border border-borderStrong bg-surface px-4 text-primary">
            Reintentar
          </button>
        </div>
      )}
      {lista && lista.length === 0 && <p className="mt-2 text-sm text-secondary">{nombre} aún no ha guardado dibujos.</p>}
      {lista && lista.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {lista.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => setAbierto(d)}
                aria-label={`Ampliar: ${alt(d)}`}
                className="block w-full rounded-control border border-borderCustom bg-surface p-1"
              >
                <img src={d.imagen} alt={alt(d)} className="w-full aspect-[4/3] object-contain" />
                <span className="block text-xs text-secondary mt-1">{fechaLarga(d.creado)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {consulta.hasNextPage && (
        <button
          type="button"
          onClick={() => void consulta.fetchNextPage()}
          disabled={consulta.isFetchingNextPage}
          className="mt-3 min-h-11 rounded-control border border-borderStrong bg-surface px-4 text-sm font-semibold text-primary disabled:opacity-60"
        >
          {consulta.isFetchingNextPage ? 'Cargando…' : 'Ver más dibujos'}
        </button>
      )}
      <Modal isOpen={abierto !== null} onClose={() => setAbierto(null)} title={abierto ? alt(abierto) : 'Dibujo'} size="lg">
        {abierto && <img src={abierto.imagen} alt={alt(abierto)} className="w-full max-h-[70vh] object-contain" />}
      </Modal>
    </Hoja>
  );
};
