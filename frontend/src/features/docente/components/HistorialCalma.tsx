import React from 'react';
import { Leaf } from 'lucide-react';
import type { CalmaDelServidor } from '@/api/docenteServidor';
import { Hoja } from '@/features/docente/components/Hoja';
import { ANIMOS, EMOCIONES, duracion, historialDeCalma, nombreDeActividad, nombreDeOrigen } from '@/features/docente/components/calma';

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' });

/** Los momentos de calma del niño en los últimos 30 días: qué sentía, desde dónde pidió calma y cómo salió. */
export const HistorialCalma: React.FC<{ calma: CalmaDelServidor[]; nombre: string }> = ({ calma, nombre }) => {
  const h = historialDeCalma(calma);
  return (
    <Hoja aria-label="Historial de calma">
      <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
        <Leaf className="w-5 h-5 text-brand" aria-hidden /> Historial de calma
      </h2>
      <p className="text-sm text-secondary">
        {h.total30 === 0 ? `${nombre} no ha usado la zona de calma en los últimos 30 días.` : `Usó la zona de calma ${h.total30} ${h.total30 === 1 ? 'vez' : 'veces'} en los últimos 30 días.`}
      </p>
      {h.total30 > 0 && (
        <>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-primary" aria-label="Patrones">
            {h.origenFrecuente && <li>Pide calma sobre todo desde: <strong>{h.origenFrecuente.nombre}</strong></li>}
            {h.emocionFrecuente && (
              <li>
                Emoción más frecuente: <span aria-hidden>{EMOCIONES[h.emocionFrecuente.emocion].icono} </span>
                <strong>{EMOCIONES[h.emocionFrecuente.emocion].nombre}</strong>
              </li>
            )}
            {h.porcentajeMejor !== null && <li><strong>{h.porcentajeMejor}%</strong> salió mejor</li>}
          </ul>
          <ul className="mt-3 flex flex-col">
            {h.momentos.map((m) => {
              const emocion = m.emocion ? EMOCIONES[m.emocion] : null;
              const animo = m.animo ? ANIMOS[m.animo] : null;
              return (
                <li key={m.id} className="border-t border-borderCustom py-2 text-sm text-primary first:border-t-0">
                  <span className="font-semibold">{fecha(m.ocurrido_at)}</span>
                  {m.origen && <span className="text-secondary"> · desde {nombreDeOrigen(m.origen)}</span>}
                  <span className="text-secondary"> · {duracion(m.segundos)}</span>
                  <div>
                    {emocion ? <><span aria-hidden>{emocion.icono} </span>Entró {emocion.nombre.toLowerCase()}</> : 'No dijo cómo se sentía'}
                    {' → '}
                    {animo ? <><span aria-hidden>{animo.icono} </span>{animo.nombre}</> : 'sin respuesta al salir'}
                  </div>
                  {m.actividades.length > 0 && <div className="text-xs text-secondary">{m.actividades.map(nombreDeActividad).join(', ')}</div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Hoja>
  );
};
