import React, { useCallback, useEffect, useId, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  borrarFecha,
  crearFecha,
  crearPeriodo,
  editarPeriodo,
  obtenerCalendario,
  type CalendarioDelServidor,
  type PeriodoDelServidor,
} from '@/api/servidor';
import { CerrarSemestre, DeshacerCierre } from '@/features/docente/components/CierreSemestre';
import { Hoja } from '@/features/docente/components/Hoja';
import { AVISO_FIN_DIAS, aClave, diasDelMes, diasEntre, fechaLarga, periodoVigente } from '@/features/docente/components/calendario';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { Button } from '@/shared/ui';

const CAMPO = 'min-h-10 w-full rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary focus-visible:border-brand';
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const nombreSugerido = (hoy: Date) => (hoy.getMonth() < 6 ? 'Primer semestre' : 'Segundo semestre');

/** Calendario pequeño del curso: mes actual, semestre, fechas importantes y recordatorio de fin de semestre. */
export const CalendarioCurso: React.FC = () => {
  // Solo un curso que esta cuenta puede ver: el guardado en el navegador puede ser de otra cuenta (daría 404).
  const cursoId = useCursoStore((s) => (s.cursos.some((c) => c.id === s.cursoId) ? s.cursoId : null));
  const puedeEditar = useAuthStore((s) => s.user?.role === 'admin' || s.user?.role === 'docente');
  const [datos, setDatos] = useState<CalendarioDelServidor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mes, setMes] = useState(() => ({ anio: new Date().getFullYear(), mes: new Date().getMonth() }));
  const [agregando, setAgregando] = useState(false);
  const [editandoSemestre, setEditandoSemestre] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [deshaciendo, setDeshaciendo] = useState(false);
  const id = useId();

  // Cada cambio (fecha nueva, semestre, cierre) pide de nuevo el calendario.
  const [version, setVersion] = useState(0);
  const cargar = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!cursoId) return;
    let vigente = true;
    obtenerCalendario(cursoId)
      .then((c) => {
        if (!vigente) return;
        setDatos(c);
        setError(null);
      })
      .catch((e: unknown) => vigente && setError(e instanceof Error ? e.message : 'No se pudo cargar el calendario.'));
    return () => {
      vigente = false;
    };
  }, [cursoId, version]);

  // Otra pestaña u otra persona puede haber cerrado o reabierto el semestre: al volver, se pide de nuevo.
  useEffect(() => {
    const alVolver = () => {
      if (!cerrando && !deshaciendo) cargar();
    };
    window.addEventListener('focus', alVolver);
    return () => window.removeEventListener('focus', alVolver);
  }, [cargar, cerrando, deshaciendo]);

  if (!cursoId) return null;

  const hoy = aClave(new Date());
  const periodo = datos ? periodoVigente(datos.periodos, hoy) : null;
  // Solo el último cierre se puede deshacer.
  const reabrible = (datos?.periodos ?? [])
    .filter((p) => p.reabrible_hasta)
    .sort((a, b) => a.reabrible_hasta!.localeCompare(b.reabrible_hasta!))
    .at(-1);
  const faltan = periodo ? diasEntre(hoy, periodo.fin) : null;
  const marcadas = new Map<string, string[]>();
  const marcar = (clave: string, texto: string) => marcadas.set(clave, [...(marcadas.get(clave) ?? []), texto]);
  datos?.periodos.forEach((p) => {
    marcar(p.inicio, `Inicio del ${p.nombre.toLowerCase()}`);
    marcar(p.fin, `Fin del ${p.nombre.toLowerCase()}`);
  });
  datos?.fechas.forEach((f) => marcar(f.fecha, f.hora ? `${f.hora} · ${f.titulo}` : f.titulo));
  const proximas = (datos?.fechas ?? []).filter((f) => f.fecha >= hoy).slice(0, 4);
  const tituloMes = new Date(mes.anio, mes.mes, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
  const moverMes = (delta: number) => setMes((m) => {
    const d = new Date(m.anio, m.mes + delta, 1);
    return { anio: d.getFullYear(), mes: d.getMonth() };
  });

  return (
    <Hoja aria-labelledby={`${id}-titulo`} className="flex flex-col gap-3">
      <h2 id={`${id}-titulo`} className="inline-flex items-center gap-2 font-display text-lg text-primary">
        <CalendarDays className="h-5 w-5 text-brand" aria-hidden /> Calendario
      </h2>
      <div className="flex items-center justify-between">
          <button type="button" onClick={() => moverMes(-1)} aria-label="Mes anterior" className="min-h-9 min-w-9 rounded-control text-secondary hover:bg-app cursor-pointer">
            <ChevronLeft className="mx-auto h-4 w-4" aria-hidden />
          </button>
          <span className="flex-1 text-center text-sm font-semibold first-letter:uppercase text-primary" aria-live="polite">{tituloMes}</span>
          <button type="button" onClick={() => moverMes(1)} aria-label="Mes siguiente" className="min-h-9 min-w-9 rounded-control text-secondary hover:bg-app cursor-pointer">
            <ChevronRight className="mx-auto h-4 w-4" aria-hidden />
          </button>
      </div>

      {error && <p role="alert" className="text-sm font-semibold text-statusDanger">{error}</p>}

      {periodo && faltan !== null && faltan <= AVISO_FIN_DIAS && (
        <div role="status" className="rounded-control bg-statusWarn-bg px-3 py-2.5 text-sm text-statusWarn">
          <p className="font-semibold">
            {faltan > 0
              ? `Faltan ${faltan} ${faltan === 1 ? 'día' : 'días'} para el fin del ${periodo.nombre.toLowerCase()} (${fechaLarga(periodo.fin)}).`
              : faltan === 0
                ? `Hoy termina el ${periodo.nombre.toLowerCase()}.`
                : `El ${periodo.nombre.toLowerCase()} terminó el ${fechaLarga(periodo.fin)}.`}
          </p>
          <p className="mt-0.5">Al cerrarlo, eliges quién sigue en el curso: el resto queda dado de baja.</p>
          {puedeEditar && (
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setCerrando(true)}>
              Cerrar semestre
            </Button>
          )}
        </div>
      )}

      {reabrible && puedeEditar && (
        <div className="rounded-control bg-tinte-azul px-3 py-2.5 text-sm text-primary">
          <p>
            Se cerró el {reabrible.nombre.toLowerCase()}. Si fue un error, se puede deshacer hasta el{' '}
            {fechaLarga(aClave(new Date(reabrible.reabrible_hasta!)))}.
          </p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setDeshaciendo(true)}>
            Deshacer cierre
          </Button>
        </div>
      )}

      <table className="w-full table-fixed text-center text-xs" aria-label={`Días de ${tituloMes}`}>
        <thead>
          <tr className="text-secondary">
            {DIAS.map((d, i) => (
              <th key={i} scope="col" className="pb-1 font-semibold">{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.ceil(diasDelMes(mes.anio, mes.mes).length / 7) }, (_, fila) => (
            <tr key={fila}>
              {diasDelMes(mes.anio, mes.mes).slice(fila * 7, fila * 7 + 7).map((dia, i) => {
                if (!dia) return <td key={i} />;
                const clave = aClave(dia);
                const notas = marcadas.get(clave);
                const esHoy = clave === hoy;
                const enPeriodo = periodo && clave >= periodo.inicio && clave <= periodo.fin;
                return (
                  <td key={i} className="py-0.5">
                    <span
                      title={notas?.join(' · ')}
                      aria-label={notas ? `${dia.getDate()}: ${notas.join(', ')}` : undefined}
                      className={`relative mx-auto flex h-7 w-7 items-center justify-center rounded-full ${
                        esHoy ? 'bg-brand font-bold text-onBrand' : enPeriodo ? 'text-primary' : 'text-secondary'
                      } ${notas && !esHoy ? 'font-bold ring-2 ring-statusWarn' : ''}`}
                    >
                      {dia.getDate()}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {datos && !periodo && puedeEditar && <DefinirSemestre cursoId={cursoId} onListo={cargar} />}
      {periodo && editandoSemestre && (
        <DefinirSemestre
          cursoId={cursoId}
          periodo={periodo}
          onListo={() => {
            setEditandoSemestre(false);
            cargar();
          }}
          onCancelar={() => setEditandoSemestre(false)}
        />
      )}
      {periodo && !editandoSemestre && (
        <p className="text-xs text-secondary">
          <span className="font-semibold text-primary">{periodo.nombre}:</span> {fechaLarga(periodo.inicio)} al {fechaLarga(periodo.fin)}
          {puedeEditar && !periodo.cerrado && (
            <button
              type="button"
              onClick={() => setEditandoSemestre(true)}
              className="ml-2 min-h-8 font-medium text-brand hover:text-brand-hover cursor-pointer"
              aria-label={`Editar el ${periodo.nombre.toLowerCase()}`}
            >
              Editar
            </button>
          )}
        </p>
      )}

      <div>
        <h3 className="text-sm font-semibold text-primary">Fechas importantes</h3>
        {proximas.length === 0 ? (
          <p className="mt-1 text-xs text-secondary">No hay fechas próximas.</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1">
            {proximas.map((f) => (
              <li key={f.id} className="flex items-center gap-2 text-sm">
                <span className="w-14 shrink-0 text-xs font-semibold text-secondary">
                  {new Date(`${f.fecha}T12:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}
                  {f.hora && <span className="block font-normal">{f.hora}</span>}
                </span>
                <span className="min-w-0 flex-1 text-primary">{f.titulo}</span>
                {puedeEditar && (
                  <button
                    type="button"
                    onClick={() => void borrarFecha(f.id).then(cargar, () => cargar())}
                    aria-label={`Quitar «${f.titulo}»`}
                    className="min-h-8 min-w-8 rounded-control text-secondary hover:bg-app hover:text-statusDanger cursor-pointer"
                  >
                    <X className="mx-auto h-4 w-4" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {puedeEditar &&
          (agregando ? (
            <AgregarFecha cursoId={cursoId} onListo={() => { setAgregando(false); void cargar(); }} onCancelar={() => setAgregando(false)} />
          ) : (
            <button type="button" onClick={() => setAgregando(true)} className="mt-1 min-h-9 text-sm font-medium text-brand hover:text-brand-hover cursor-pointer">
              + Agregar fecha
            </button>
          ))}
      </div>

      {periodo && cerrando && (
        <CerrarSemestre
          periodoId={periodo.id}
          nombre={periodo.nombre}
          cursoId={cursoId}
          onCerrar={() => {
            setCerrando(false);
            cargar();
          }}
          onListo={() => {
            setCerrando(false);
            cargar();
          }}
        />
      )}
      {reabrible && deshaciendo && (
        <DeshacerCierre
          periodoId={reabrible.id}
          nombre={reabrible.nombre}
          cursoId={cursoId}
          onCerrar={() => {
            setDeshaciendo(false);
            cargar();
          }}
          onListo={() => {
            setDeshaciendo(false);
            cargar();
          }}
        />
      )}
    </Hoja>
  );
};

/** Crea el semestre del curso o, con `periodo`, corrige su nombre y fechas (mientras no esté cerrado). */
const DefinirSemestre: React.FC<{ cursoId: string; periodo?: PeriodoDelServidor; onListo: () => void; onCancelar?: () => void }> = ({
  cursoId,
  periodo,
  onListo,
  onCancelar,
}) => {
  const [nombre, setNombre] = useState(periodo?.nombre ?? nombreSugerido(new Date()));
  const [inicio, setInicio] = useState(periodo?.inicio ?? aClave(new Date()));
  const [fin, setFin] = useState(periodo?.fin ?? '');
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fin) return setError('Elige la fecha de término.');
    try {
      const datos = { nombre: nombre.trim(), inicio, fin };
      await (periodo ? editarPeriodo(periodo.id, datos) : crearPeriodo(cursoId, datos));
      onListo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el semestre.');
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate className="flex flex-col gap-2 rounded-control bg-tinte-azul px-3 py-3" aria-labelledby={`${id}-t`}>
      <p id={`${id}-t`} className="text-sm font-semibold text-primary">{periodo ? 'Corrige el semestre' : 'Define el semestre'}</p>
      <label className="text-xs font-semibold text-primary">
        Nombre
        <input type="text" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} className={`mt-1 ${CAMPO}`} />
      </label>
      <div className="grid grid-cols-1 gap-2">
        <label className="text-xs font-semibold text-primary">
          Inicio
          <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className={`mt-1 ${CAMPO}`} />
        </label>
        <label className="text-xs font-semibold text-primary">
          Fin
          <input type="date" value={fin} min={inicio} onChange={(e) => setFin(e.target.value)} className={`mt-1 ${CAMPO}`} />
        </label>
      </div>
      {error && <p role="alert" className="text-xs font-semibold text-statusDanger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm">Guardar semestre</Button>
        {onCancelar && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancelar}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
};

const AgregarFecha: React.FC<{ cursoId: string; onListo: () => void; onCancelar: () => void }> = ({ cursoId, onListo, onCancelar }) => {
  const [fecha, setFecha] = useState(aClave(new Date()));
  const [hora, setHora] = useState('');
  const [titulo, setTitulo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) return setError('Escribe qué pasa ese día.');
    try {
      await crearFecha(cursoId, { fecha, hora: hora || null, titulo: titulo.trim() });
      onListo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la fecha.');
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate className="mt-2 flex flex-col gap-2">
      <label className="text-xs font-semibold text-primary">
        Fecha
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={`mt-1 ${CAMPO}`} />
      </label>
      <label className="text-xs font-semibold text-primary">
        Hora <span className="font-normal text-secondary">(opcional)</span>
        <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={`mt-1 ${CAMPO}`} />
      </label>
      <label className="text-xs font-semibold text-primary">
        Qué pasa ese día
        <input type="text" maxLength={80} placeholder="Reunión de apoderados" value={titulo} onChange={(e) => setTitulo(e.target.value)} className={`mt-1 ${CAMPO}`} />
      </label>
      {error && <p role="alert" className="text-xs font-semibold text-statusDanger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm">Guardar</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
      </div>
    </form>
  );
};
