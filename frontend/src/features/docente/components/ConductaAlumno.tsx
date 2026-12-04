import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import { borrarConducta, claves, crearConducta, mensajeDeError, useConductaDeEstudiante } from '@/api/docenteServidor';
import { Hoja } from '@/features/docente/components/Hoja';
import { aValorLocal, deValorLocalAIso, fechaYHora } from '@/features/docente/components/pausas';
import { Button } from '@/shared/ui/Button';

const MIN_PASO = 3;
const MAX = 1000;
const campo = 'w-full rounded-control border border-borderStrong bg-surface p-3 text-sm text-primary';

/** Registro de hechos de conducta: solo lo ve el personal del liceo. */
export const ConductaAlumno: React.FC<{ alumnoId: string; nombre: string }> = ({ alumnoId, nombre }) => {
  const consulta = useConductaDeEstudiante(alumnoId);
  const cliente = useQueryClient();
  const [cuando, setCuando] = useState(() => aValorLocal(new Date()));
  const [paso, setPaso] = useState('');
  const [ayudo, setAyudo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [porBorrar, setPorBorrar] = useState<string | null>(null);

  const refrescar = () => cliente.invalidateQueries({ queryKey: claves.conducta(alumnoId) });
  const pasoValido = paso.trim().length >= MIN_PASO;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAviso(null);
    const iso = deValorLocalAIso(cuando);
    if (!iso) return setError('Indica una fecha y hora válidas.');
    if (!pasoValido) return setError(`Cuenta qué pasó con al menos ${MIN_PASO} letras.`);
    setGuardando(true);
    try {
      await crearConducta(alumnoId, { ocurrido_at: iso, que_paso: paso.trim(), que_ayudo: ayudo.trim() || null });
      setPaso('');
      setAyudo('');
      setCuando(aValorLocal(new Date()));
      setAviso('Registro guardado.');
      await refrescar();
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo guardar el registro.'));
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (id: string) => {
    setError(null);
    setAviso(null);
    try {
      await borrarConducta(id);
      setPorBorrar(null);
      await refrescar();
    } catch (err) {
      setPorBorrar(null);
      setError(mensajeDeError(err, 'No se pudo borrar el registro.'));
    }
  };

  return (
    <Hoja aria-label="Registro de conducta">
      <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
        <NotebookPen className="w-5 h-5 text-brand" aria-hidden /> Registro de conducta de {nombre}
      </h2>
      <p className="mt-1 text-sm text-secondary">Solo lo ve el personal del liceo. Escribe hechos, sin datos de salud ni diagnósticos.</p>

      <form onSubmit={guardar} className="mt-3 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="conducta-cuando" className="text-sm font-bold text-primary">Fecha y hora</label>
          <input id="conducta-cuando" type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} className={`${campo} max-w-xs`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="conducta-paso" className="text-sm font-bold text-primary">¿Qué pasó?</label>
          <textarea id="conducta-paso" required rows={3} maxLength={MAX} value={paso} onChange={(e) => setPaso(e.target.value)} aria-describedby="conducta-paso-n" className={`${campo} resize-none`} />
          <span id="conducta-paso-n" className="text-xs text-secondary self-end">{paso.length} / {MAX}</span>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="conducta-ayudo" className="text-sm font-bold text-primary">¿Qué ayudó? (opcional)</label>
          <textarea id="conducta-ayudo" rows={2} maxLength={MAX} value={ayudo} onChange={(e) => setAyudo(e.target.value)} aria-describedby="conducta-ayudo-n" className={`${campo} resize-none`} />
          <span id="conducta-ayudo-n" className="text-xs text-secondary self-end">{ayudo.length} / {MAX}</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {aviso && <span role="status" className="text-sm font-semibold text-statusOk">✓ {aviso}</span>}
          <Button type="submit" variant="secondary" size="sm" loading={guardando} disabled={!pasoValido}>
            Guardar registro
          </Button>
        </div>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}

      {consulta.isPending && <p role="status" className="mt-3 text-sm text-secondary">Cargando registros…</p>}
      {consulta.error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold text-statusDanger">
          {mensajeDeError(consulta.error, 'No se pudo cargar el registro.')}
          <button type="button" onClick={() => void consulta.refetch()} className="min-h-11 rounded-control border border-borderStrong bg-surface px-4 text-primary">
            Reintentar
          </button>
        </div>
      )}
      {consulta.data && consulta.data.length === 0 && <p className="mt-3 text-sm text-secondary">Aún no hay registros de {nombre}.</p>}
      {consulta.data && consulta.data.length > 0 && (
        <ul className="mt-3 flex flex-col">
          {consulta.data.map((r) => (
            <li key={r.id} className="border-t border-borderCustom py-3 first:border-t-0">
              <p className="text-xs text-secondary">
                {fechaYHora(r.ocurrido_at)}
                {r.autor ? ` · ${r.autor}` : ''}
              </p>
              <p className="mt-1 text-sm text-primary whitespace-pre-line"><span className="font-bold">Qué pasó: </span>{r.que_paso}</p>
              {r.que_ayudo && <p className="mt-1 text-sm text-primary whitespace-pre-line"><span className="font-bold">Qué ayudó: </span>{r.que_ayudo}</p>}
              {r.propio &&
                (porBorrar === r.id ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-sm text-primary">¿Borrar este registro?</span>
                    <Button variant="danger" size="sm" onClick={() => void borrar(r.id)} aria-label="Confirmar borrar registro">Sí, borrar</Button>
                    <Button variant="ghost" size="sm" onClick={() => setPorBorrar(null)}>Cancelar</Button>
                  </div>
                ) : (
                  <Button variant="ghost" size="sm" className="mt-1" onClick={() => setPorBorrar(r.id)} aria-label={`Borrar registro del ${fechaYHora(r.ocurrido_at)}`}>
                    Borrar
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </Hoja>
  );
};
