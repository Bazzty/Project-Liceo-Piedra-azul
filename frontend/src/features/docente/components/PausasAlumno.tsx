import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pause } from 'lucide-react';
import { claves, guardarPausas, mensajeDeError, usePausasDeEstudiante, type PausasDelServidor, type SeccionPausable } from '@/api/docenteServidor';
import { Hoja } from '@/features/docente/components/Hoja';
import { hastaCuando, minutosHastaFinDelDia, pausaVigente } from '@/features/docente/components/pausas';
import { Button } from '@/shared/ui/Button';

const SECCIONES: { id: SeccionPausable; nombre: string }[] = [
  { id: 'tienda', nombre: 'Tienda del osito' },
  { id: 'juegos', nombre: 'Juegos' },
];

/** Pausas de la docente: por un rato, el niño no ve la tienda o los juegos. No pierde nada de lo ganado. */
export const PausasAlumno: React.FC<{ alumnoId: string; nombre: string }> = ({ alumnoId, nombre }) => {
  const consulta = usePausasDeEstudiante(alumnoId);
  const cliente = useQueryClient();
  const [ocupada, setOcupada] = useState<SeccionPausable | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cambiar = async (seccion: SeccionPausable, minutos: number | null) => {
    setError(null);
    setOcupada(seccion);
    try {
      const nuevas = await guardarPausas(alumnoId, { [seccion]: minutos });
      cliente.setQueryData<PausasDelServidor>(claves.pausas(alumnoId), nuevas);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo guardar la pausa.'));
    } finally {
      setOcupada(null);
    }
  };

  return (
    <Hoja aria-label="Pausas de la tienda y los juegos">
      <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
        <Pause className="w-5 h-5 text-brand" aria-hidden /> Pausas para {nombre}
      </h2>
      <p className="mt-1 text-sm text-secondary">
        {nombre} no pierde nada de lo que ganó: durante la pausa solo no verá esa opción.
      </p>
      {consulta.isPending && <p role="status" className="mt-2 text-sm text-secondary">Cargando pausas…</p>}
      {consulta.error && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm font-semibold text-statusDanger">
          {mensajeDeError(consulta.error, 'No se pudieron cargar las pausas.')}
          <button type="button" onClick={() => void consulta.refetch()} className="min-h-11 rounded-control border border-borderStrong bg-surface px-4 text-primary">
            Reintentar
          </button>
        </div>
      )}
      {consulta.data && (
        <ul className="mt-3 flex flex-col gap-4">
          {SECCIONES.map(({ id, nombre: etiqueta }) => {
            const hasta = consulta.data[id];
            const pausada = pausaVigente(hasta);
            const deshabilitado = ocupada !== null;
            return (
              <li key={id} className="border-t border-borderCustom pt-3 first:border-t-0 first:pt-0">
                <p className="text-sm font-bold text-primary">{etiqueta}</p>
                <p className="text-sm text-secondary">{pausada && hasta ? `En pausa hasta ${hastaCuando(hasta)}.` : 'Sin pausa.'}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" disabled={deshabilitado} onClick={() => void cambiar(id, 15)} aria-label={`Pausar ${etiqueta} 15 minutos`}>
                    15 min
                  </Button>
                  <Button variant="secondary" size="sm" disabled={deshabilitado} onClick={() => void cambiar(id, 30)} aria-label={`Pausar ${etiqueta} 30 minutos`}>
                    30 min
                  </Button>
                  <Button variant="secondary" size="sm" disabled={deshabilitado} onClick={() => void cambiar(id, minutosHastaFinDelDia())} aria-label={`Pausar ${etiqueta} el resto del día`}>
                    Resto del día
                  </Button>
                  {pausada && (
                    <Button variant="ghost" size="sm" disabled={deshabilitado} onClick={() => void cambiar(id, null)} aria-label={`Quitar pausa de ${etiqueta}`}>
                      Quitar pausa
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}
    </Hoja>
  );
};
