import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { claves, crearReconocimiento, deshacerReconocimiento, mensajeDeError, useReconocimientosDeEstudiante } from '@/api/docenteServidor';
import { Hoja } from '@/features/docente/components/Hoja';
import { esHoy, fechaYHora, puedeDeshacer } from '@/features/docente/components/pausas';
import { Button } from '@/shared/ui/Button';
import { OptionButton } from '@/shared/ui/OptionButton';

const MAX_MOTIVO = 120;
const OPCIONES = [1, 2, 3, 4, 5];

/** Monedas que la docente da como reconocimiento (hasta 10 por día, lo controla el servidor). */
export const ReconocimientosAlumno: React.FC<{ alumnoId: string; nombre: string }> = ({ alumnoId, nombre }) => {
  const consulta = useReconocimientosDeEstudiante(alumnoId);
  const cliente = useQueryClient();
  const [monedas, setMonedas] = useState<number | null>(null);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const refrescar = () => cliente.invalidateQueries({ queryKey: claves.reconocimientos(alumnoId) });
  const hoy = (consulta.data ?? []).filter((r) => esHoy(r.creado)).reduce((suma, r) => suma + r.monedas, 0);

  const dar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (monedas === null) return setError('Elige cuántas monedas dar.');
    setError(null);
    setAviso(null);
    setGuardando(true);
    try {
      await crearReconocimiento(alumnoId, { monedas, motivo: motivo.trim() || null });
      setMonedas(null);
      setMotivo('');
      setAviso('Reconocimiento entregado.');
      await refrescar();
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo dar el reconocimiento.'));
    } finally {
      setGuardando(false);
    }
  };

  const deshacer = async (id: string) => {
    setError(null);
    setAviso(null);
    try {
      await deshacerReconocimiento(id);
      await refrescar();
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo deshacer el reconocimiento.'));
    }
  };

  return (
    <Hoja aria-label="Reconocimientos">
      <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
        <Heart className="w-5 h-5 text-brand" aria-hidden /> Reconocimientos para {nombre}
      </h2>
      <p className="mt-1 text-sm text-secondary">Una forma de decirle «lo notamos»: son monedas de reconocimiento por algo bueno que hizo.</p>
      {consulta.data && <p className="mt-1 text-sm font-semibold text-primary" role="status">Hoy se dieron {hoy} de 10 monedas.</p>}

      <form onSubmit={dar} className="mt-3 flex flex-col gap-3">
        <div role="radiogroup" aria-label="Cantidad de monedas" className="flex flex-wrap gap-2">
          {OPCIONES.map((n) => (
            <OptionButton key={n} selected={monedas === n} onClick={() => setMonedas(n)} aria-label={`${n} ${n === 1 ? 'moneda' : 'monedas'}`} className="min-h-12 min-w-12 px-4 text-lg font-bold">
              {n}
            </OptionButton>
          ))}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="reconocimiento-motivo" className="text-sm font-bold text-primary">Motivo (opcional)</label>
          <input
            id="reconocimiento-motivo"
            type="text"
            maxLength={MAX_MOTIVO}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            aria-describedby="reconocimiento-motivo-n"
            className="w-full rounded-control border border-borderStrong bg-surface p-3 text-sm text-primary"
          />
          <span id="reconocimiento-motivo-n" className="text-xs text-secondary self-end">{motivo.length} / {MAX_MOTIVO}</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {aviso && <span role="status" className="text-sm font-semibold text-statusOk">✓ {aviso}</span>}
          <Button type="submit" variant="secondary" size="sm" loading={guardando} disabled={monedas === null}>
            Dar reconocimiento
          </Button>
        </div>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}

      {consulta.isPending && <p role="status" className="mt-3 text-sm text-secondary">Cargando reconocimientos…</p>}
      {consulta.error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold text-statusDanger">
          {mensajeDeError(consulta.error, 'No se pudieron cargar los reconocimientos.')}
          <button type="button" onClick={() => void consulta.refetch()} className="min-h-11 rounded-control border border-borderStrong bg-surface px-4 text-primary">
            Reintentar
          </button>
        </div>
      )}
      {consulta.data && consulta.data.length === 0 && <p className="mt-3 text-sm text-secondary">Aún no hay reconocimientos para {nombre}.</p>}
      {consulta.data && consulta.data.length > 0 && (
        <ul className="mt-3 flex flex-col">
          {consulta.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-borderCustom py-3 first:border-t-0">
              <div className="min-w-0">
                <p className="text-sm text-primary">
                  <span className="font-bold">{r.monedas} {r.monedas === 1 ? 'moneda' : 'monedas'}</span>
                  {r.motivo ? ` · ${r.motivo}` : ''}
                </p>
                <p className="text-xs text-secondary">
                  {fechaYHora(r.creado)}
                  {r.autor ? ` · ${r.autor}` : ''}
                </p>
              </div>
              {r.propio && puedeDeshacer(r.creado) && (
                <Button variant="ghost" size="sm" onClick={() => void deshacer(r.id)} aria-label={`Deshacer reconocimiento de ${r.monedas} ${r.monedas === 1 ? 'moneda' : 'monedas'}`}>
                  Deshacer
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Hoja>
  );
};
