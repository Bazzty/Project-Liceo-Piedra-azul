import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, ClipboardList, Pencil, Trash2 } from 'lucide-react';
import { useAlumnos, useCuentos, useNiveles } from '@/api';
import { tipoDe } from '@/api/cuentosServidor';
import { mensajeDeError, useActividadDeEstudiante, useBorrarTarea, useCrearTarea, useTareasDelCurso, type DatosDeTarea } from '@/api/docenteServidor';
import { usePlanSemanal } from '@/features/docente/components/usePlanSemanal';
import { CrearActividad } from '@/features/docente/components/CrearActividad';
import { EtiquetaTarea } from '@/features/docente/components/BloquesActividad';
import { BuscadorDeCuentos } from '@/features/docente/components/BuscadorDeCuentos';
import { EstadoCuento } from '@/features/docente/components/EstadoCuento';
import { agruparPorTema, filtrarCuentos, hayFiltro, SIN_FILTRO, temasDe, type FiltroDeCuentos } from '@/features/docente/components/filtrarCuentos';
import { Cargando, ErrorDeCarga } from '@/features/docente/components/estadoDeCarga';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { palabrasDificiles, resultadosDeJuegos } from '@/features/docente/components/resultados';
import { estadoParaPantalla } from '@/features/docente/components/tareas';
import { useActividadesDelCurso, useDesdeDeActividad } from '@/features/docente/components/useActividadesDelCurso';
import { formatearLimite } from '@/features/tareas/estadoTarea';
import { UnidadesDeLeer } from '@/features/docente/components/UnidadesDeLeer';
import { Button, confirmar } from '@/shared/ui';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useCursoStore, useEtiquetaCurso } from '@/features/docente/useCursoStore';
import type { Cuento } from '@/types';

const CAMPO = 'w-full min-h-12 rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary';

const palabrasDe = (c: Cuento) => new Set(c.paginas.flatMap((p) => p.palabras.map((w) => w.texto.toLowerCase())));

/** Fecha límite por defecto de lo sugerido: el próximo viernes (AAAA-MM-DD). */
const proximoViernes = () => {
  const d = new Date();
  const faltan = (5 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + faltan);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Actividades: dejar un cuento con sus juegos como tarea, ver cómo va cada niño y qué palabras cuestan más. */
export const ActividadesPanel: React.FC = () => {
  const nombreCurso = useEtiquetaCurso();
  const cursoId = useCursoStore((st) => st.cursoId);
  const alumnos = useAlumnos();
  const cuentos = useCuentos();
  // El id del nivel no siempre coincide con su letra (p. ej. 'nivel-b' es el nivel D): se muestra el código.
  const codigoDeNivel = new Map((useNiveles() ?? []).map((n) => [n.id, n.codigo]));
  const tareas = useTareasDelCurso(cursoId);
  const crearTarea = useCrearTarea(cursoId);
  const borrarTarea = useBorrarTarea(cursoId);
  const [params] = useSearchParams();
  const refuerzoDe = params.get('alumno');
  const user = useAuthStore((st) => st.user);
  const [filtro, setFiltro] = useState<FiltroDeCuentos>(SIN_FILTRO);

  const { propuestas: plan, error: errorDelPlan, reintentar: reintentarPlan } = usePlanSemanal();
  // Solo se asigna lo publicado que el servidor conoce: las actividades de antes que siguen solo en este navegador (origen 'local')
  // se rechazarían, y lo que está en borrador o en revisión todavía no pasa a los niños.
  const publicados = useMemo(() => (cuentos ?? []).filter((c) => c.estado === 'publicado' && c.origen !== 'local'), [cuentos]);
  const elegibles = useMemo(() => filtrarCuentos(publicados, filtro), [publicados, filtro]);
  const grupos = useMemo(() => agruparPorTema(elegibles, filtro.temaId), [elegibles, filtro.temaId]);
  const temasConocidos = useMemo(() => temasDe(publicados), [publicados]);
  const idsDelCurso = useMemo(() => (alumnos ?? []).map((a) => a.id ?? '').filter(Boolean), [alumnos]);
  const actividadesDelCurso = useActividadesDelCurso(idsDelCurso);
  const desde = useDesdeDeActividad();
  const actividadDelRefuerzo = useActividadDeEstudiante(refuerzoDe, desde).data;

  // Si viene de «Asignar refuerzo», se sugieren los cuentos que traen las palabras que le cuestan
  const sugeridos = useMemo(() => {
    if (!refuerzoDe || !actividadDelRefuerzo) return { palabras: [] as string[], cuentos: new Map<string, string[]>() };
    const palabras = palabrasDificiles(resultadosDeJuegos(actividadDelRefuerzo.juegos), 6).map((d) => d.palabra.toLowerCase());
    const mapa = new Map<string, string[]>();
    publicados.forEach((c) => {
      const propias = palabrasDe(c);
      const coinciden = palabras.filter((p) => propias.has(p));
      if (c.id && coinciden.length > 0) mapa.set(c.id, coinciden);
    });
    return { palabras, cuentos: mapa };
  }, [refuerzoDe, actividadDelRefuerzo, publicados]);

  // Actividades de la docente: las del servidor (se editan mientras son borrador) y las de antes que siguen solo en este navegador
  const propias = useMemo(
    () => (cuentos ?? []).filter((c) => tipoDe(c) === 'actividad' && (c.origen === 'local' || (c.origen === 'servidor' && !!user && c.autor?.id === user.id))),
    [cuentos, user],
  );
  const [editando, setEditando] = useState<string | null>(null);
  const cuentoEnEdicion = propias.find((c) => c.id === editando && c.origen === 'servidor' && c.estado === 'borrador');

  const [cuentoElegido, setCuentoElegido] = useState<string | null>(null);
  const [destino, setDestino] = useState<'todos' | 'algunos'>(refuerzoDe ? 'algunos' : 'todos');
  const [seleccion, setSeleccion] = useState<string[]>(refuerzoDe ? [refuerzoDe] : []);
  const [limite, setLimite] = useState('');
  const [nota, setNota] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; error: boolean } | null>(null);

  // Por defecto, el cuento que más palabras difíciles incluye
  const masAdecuado = [...sugeridos.cuentos.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  const idsElegibles = new Set(elegibles.map((c) => c.id));
  const cuentoId =
    (cuentoElegido && idsElegibles.has(cuentoElegido) ? cuentoElegido : null) ??
    (masAdecuado && idsElegibles.has(masAdecuado) ? masAdecuado : null) ??
    elegibles[0]?.id ??
    '';
  const nombreDe = (id: string) => alumnos?.find((a) => a.id === id)?.nombre ?? 'Estudiante';

  const dificultadCurso = useMemo(
    () => palabrasDificiles(resultadosDeJuegos([...actividadesDelCurso.porEstudiante.values()].flatMap((a) => a.juegos)), 8),
    [actividadesDelCurso.porEstudiante],
  );

  const puedeAsignar = !!cursoId && !!cuentoId && (destino === 'todos' || seleccion.length > 0) && !crearTarea.isPending;

  const datosDe = (cuento: string, destinoDeLaTarea: 'todos' | string[], limiteDeLaTarea: string, notaDeLaTarea: string): DatosDeTarea => ({
    cuento,
    para_todo_el_curso: destinoDeLaTarea === 'todos',
    ...(destinoDeLaTarea === 'todos' ? {} : { estudiante_ids: destinoDeLaTarea }),
    ...(limiteDeLaTarea ? { limite: limiteDeLaTarea } : {}),
    ...(notaDeLaTarea.trim() ? { nota: notaDeLaTarea.trim() } : {}),
  });

  const avisar = (texto: string, esError = false) => {
    setAviso({ texto, error: esError });
    setTimeout(() => setAviso(null), esError ? 8000 : 3500);
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeAsignar) return;
    try {
      await crearTarea.mutateAsync(datosDe(cuentoId, destino === 'todos' ? 'todos' : seleccion, limite, nota));
      setNota('');
      avisar(destino === 'todos' ? 'Tarea asignada a todo el curso.' : `Tarea asignada a ${seleccion.length} ${seleccion.length === 1 ? 'estudiante' : 'estudiantes'}.`);
    } catch (error) {
      avisar(mensajeDeError(error, 'No se pudo asignar la tarea.'), true);
    }
  };

  const asignarPropuestas = async (propuestas: NonNullable<typeof plan>) => {
    try {
      for (const p of propuestas) await crearTarea.mutateAsync(datosDe(p.cuento.id ?? '', p.destino, proximoViernes(), p.etiqueta));
      avisar(propuestas.length === 1 ? 'Tarea asignada.' : `${propuestas.length} tareas asignadas.`);
    } catch (error) {
      avisar(mensajeDeError(error, 'No se pudo asignar la tarea.'), true);
    }
  };

  const quitar = async (id: string) => {
    try {
      await borrarTarea.mutateAsync(id);
    } catch (error) {
      avisar(mensajeDeError(error, 'No se pudo quitar la tarea.'), true);
    }
  };

  const alternar = (id: string) => setSeleccion((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  if (!alumnos || !cuentos) return <Cargando>Cargando actividades…</Cargando>;

  return (
    <>
      <EncabezadoPagina
        etiqueta={nombreCurso}
        titulo="Actividades"
        descripcion="Deja un cuento con sus juegos como tarea para todo el curso o para algunos niños, y mira quién la hizo y cómo le fue."
      />

      {errorDelPlan && <ErrorDeCarga mensaje={`No se pudo armar el plan sugerido: ${errorDelPlan}`} onReintentar={reintentarPlan} />}
      <UnidadesDeLeer />

      {plan && plan.length > 0 && (
        <Hoja aria-label="Plan sugerido para la semana">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-brand" aria-hidden /> Plan sugerido para esta semana
              </h2>
              <p className="text-xs text-secondary">Sale de cómo va el curso. Es una sugerencia: tú decides qué asignar. Quedan para el viernes.</p>
            </div>
            <Button
              variant="secondary"
              size="md"
              onClick={() => void asignarPropuestas(plan)}
              disabled={crearTarea.isPending}
            >
              Asignar todo el plan
            </Button>
          </div>
          <ul className="mt-2 flex flex-col">
            {plan.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-borderCustom py-3">
                <div className="min-w-0">
                  <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">{p.etiqueta}</p>
                  <p className="font-display text-xl font-semibold text-primary">{p.cuento.titulo}</p>
                  <p className="text-sm text-secondary">{p.motivo}</p>
                </div>
                <Button
                  size="md"
                  onClick={() => void asignarPropuestas([p])}
                  disabled={crearTarea.isPending}
                  aria-label={`Asignar ${p.cuento.titulo}`}
                >
                  Asignar
                </Button>
              </li>
            ))}
          </ul>
        </Hoja>
      )}

      {cuentoEnEdicion ? (
        <CrearActividad key={cuentoEnEdicion.id} cuento={cuentoEnEdicion} alCrear={(id) => setCuentoElegido(id)} alCerrar={() => setEditando(null)} />
      ) : (
        <CrearActividad alCrear={(id) => setCuentoElegido(id)} />
      )}

      {propias.length > 0 && !cuentoEnEdicion && (
        <Hoja aria-label="Mis actividades propias">
          <h2 className="font-display text-2xl font-semibold text-primary">Mis actividades propias</h2>
          <p className="mt-1 text-sm text-secondary">Solo las aprobadas por otra docente se pueden asignar como tarea. Un borrador se puede editar; para cambiar una aprobada, usa «Volver a editar» en Cuentos.</p>
          <ul className="mt-2 flex flex-col">
            {propias.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-borderCustom py-3">
                <div className="min-w-0">
                  <p className="font-display text-xl font-semibold text-primary">{c.titulo}</p>
                  {c.origen === 'local' ? (
                    <p className="text-xs text-statusWarn">Solo en este equipo: súbela desde «Cuentos» para que otra docente la revise y se pueda asignar.</p>
                  ) : (
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-secondary">
                      <EstadoCuento estado={c.estado} />
                      {(c.temas ?? []).length > 0 && <span>{(c.temas ?? []).map((t) => t.nombre).join(', ')}</span>}
                    </p>
                  )}
                  {c.comentarioRevision && <p className="text-xs text-statusWarn">Devuelta: {c.comentarioRevision}</p>}
                </div>
                {c.origen === 'servidor' && c.estado === 'borrador' && (
                  <Button variant="secondary" size="md" onClick={() => setEditando(c.id ?? null)} aria-label={`Editar ${c.titulo}`}>
                    <Pencil className="w-4 h-4" aria-hidden /> Editar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Hoja>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Hoja>
          <h2 className="font-display text-2xl font-semibold text-primary">Asignar tarea</h2>
          {refuerzoDe && (
            <p className="mt-2 rounded-control border border-statusInfo bg-statusInfo-bg px-3 py-2 text-sm text-statusInfo">
              Refuerzo para <strong>{nombreDe(refuerzoDe)}</strong>.{' '}
              {sugeridos.palabras.length > 0
                ? `Le cuestan: ${sugeridos.palabras.join(', ')}. ${sugeridos.cuentos.size > 0 ? 'Los cuentos marcados con ★ las incluyen.' : ''}`
                : 'Aún no hay palabras que le cuesten registradas.'}
            </p>
          )}
          <form onSubmit={(e) => void enviar(e)} className="mt-3 flex flex-col gap-4">
            <BuscadorDeCuentos
              idBase="tarea"
              etiquetaBusqueda="Buscar cuento o actividad"
              filtro={filtro}
              onChange={setFiltro}
              conocidos={temasConocidos}
              resultados={elegibles.length}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tarea-cuento" className="text-sm font-semibold text-primary">Cuento y juegos</label>
              <select id="tarea-cuento" value={cuentoId} onChange={(e) => setCuentoElegido(e.target.value)} className={CAMPO}>
                {grupos.map((g) => {
                  const opciones = g.cuentos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {sugeridos.cuentos.has(c.id ?? '') ? '★ ' : ''}
                      {tipoDe(c) === 'actividad' ? 'Actividad · ' : ''}
                      {c.titulo} · Nivel {codigoDeNivel.get(c.nivelId) ?? '?'}
                      {sugeridos.cuentos.has(c.id ?? '') ? ` · incluye: ${sugeridos.cuentos.get(c.id ?? '')?.join(', ')}` : ''}
                    </option>
                  ));
                  // Sin ningún tema en la lista no hace falta agrupar
                  return grupos.length === 1 && g.tema === null ? opciones : (
                    <optgroup key={g.tema?.id ?? 'sin-tema'} label={g.tema?.nombre ?? 'Sin tema'}>
                      {opciones}
                    </optgroup>
                  );
                })}
              </select>
              {elegibles.length === 0 && (
                <p role="status" className="text-xs font-semibold text-statusWarn">
                  {hayFiltro(filtro) ? 'Ningún cuento ni actividad aprobado coincide con la búsqueda.' : 'Aún no hay cuentos ni actividades aprobados para asignar.'}
                </p>
              )}
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-semibold text-primary">¿Para quién?</legend>
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 min-h-10 text-sm cursor-pointer">
                  <input type="radio" name="destino" checked={destino === 'todos'} onChange={() => setDestino('todos')} className="w-4 h-4 accent-[var(--brand)]" />
                  Todo el curso
                </label>
                <label className="inline-flex items-center gap-2 min-h-10 text-sm cursor-pointer">
                  <input type="radio" name="destino" checked={destino === 'algunos'} onChange={() => setDestino('algunos')} className="w-4 h-4 accent-[var(--brand)]" />
                  Algunos estudiantes
                </label>
              </div>
              {destino === 'algunos' && (
                <ul className="flex flex-wrap gap-2" aria-label="Estudiantes">
                  {alumnos.map((a) => {
                    const activo = a.id ? seleccion.includes(a.id) : false;
                    return (
                      <li key={a.id}>
                        <label className={`inline-flex items-center gap-2 min-h-10 rounded-control border px-3 text-sm font-semibold cursor-pointer ${activo ? 'border-brand bg-brand/10 text-brand' : 'border-borderStrong text-primary'}`}>
                          <input type="checkbox" checked={activo} onChange={() => a.id && alternar(a.id)} className="w-4 h-4 accent-[var(--brand)]" />
                          {a.nombre}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tarea-limite" className="text-sm font-semibold text-primary">Para el día (opcional)</label>
                <input id="tarea-limite" type="date" value={limite} onChange={(e) => setLimite(e.target.value)} className={CAMPO} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tarea-nota" className="text-sm font-semibold text-primary">Nota (opcional)</label>
                <input id="tarea-nota" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={80} placeholder="Ej.: Refuerzo de vocales" className={CAMPO} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              {aviso && (
                <span role={aviso.error ? 'alert' : 'status'} className={`text-sm font-semibold ${aviso.error ? 'text-statusDanger' : 'text-statusOk'}`}>
                  {aviso.error ? aviso.texto : `✓ ${aviso.texto}`}
                </span>
              )}
              <Button type="submit" size="lg" disabled={!puedeAsignar}>
                <ClipboardList className="w-5 h-5" aria-hidden /> Asignar tarea
              </Button>
            </div>
          </form>
        </Hoja>

        <Hoja>
          <h2 className="font-display text-2xl font-semibold text-primary">Lo que más cuesta al curso</h2>
          <p className="text-xs text-secondary">Palabras en las que los niños pidieron ayuda en los juegos</p>
          {dificultadCurso.length === 0 ? (
            <p className="mt-3 text-sm text-secondary">Todavía no hay datos de juegos.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {dificultadCurso.map((p, i) => (
                <li key={p.palabra} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-3">
                  <span className="font-display text-xl font-semibold text-secondary">{i + 1}</span>
                  <span className="text-base font-bold text-primary">{p.palabra}</span>
                  <span className="text-sm text-secondary">{p.veces} {p.veces === 1 ? 'vez' : 'veces'}</span>
                </li>
              ))}
            </ol>
          )}
        </Hoja>
      </div>

      <Hoja aria-label="Tareas asignadas">
        <h2 className="font-display text-2xl font-semibold text-primary">Tareas asignadas</h2>
        {tareas.isPending && cursoId ? (
          <div className="mt-3">
            <Cargando>Cargando las tareas…</Cargando>
          </div>
        ) : tareas.error ? (
          <div className="mt-3">
            <ErrorDeCarga mensaje={mensajeDeError(tareas.error, 'No se pudieron cargar las tareas.')} onReintentar={() => void tareas.refetch()} />
          </div>
        ) : (tareas.data ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-secondary">Aún no has asignado tareas.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {(tareas.data ?? []).map((t) => {
              const titulo = t.titulo || cuentos.find((c) => c.id === t.cuento)?.titulo || 'Cuento';
              const hechas = t.estudiantes.filter((e) => e.estado === 'hecha').length;
              const porcentaje = t.estudiantes.length > 0 ? Math.round((hechas / t.estudiantes.length) * 100) : 0;
              return (
                <li key={t.id} className="border-t border-borderCustom py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-xl font-semibold text-primary">{titulo}</p>
                      <p className="text-sm text-secondary">
                        {t.para_todo_el_curso ? 'Todo el curso' : t.estudiantes.map((e) => nombreDe(e.id)).join(', ')}
                        {t.limite ? ` · Para el ${formatearLimite(t.limite)}` : ' · Sin fecha límite'}
                        {t.nota ? ` · ${t.nota}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <p className="text-sm font-semibold text-primary">{hechas} de {t.estudiantes.length} hechas</p>
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmar(`¿Quitar la tarea «${titulo}»? Los niños ya no la verán.`, { aceptar: 'Quitar tarea', peligro: true })) void quitar(t.id);
                        }}
                        disabled={borrarTarea.isPending}
                        aria-label={`Quitar la tarea ${titulo}`}
                        className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-control text-secondary hover:text-statusDanger hover:bg-statusDanger-bg cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-5 h-5" aria-hidden />
                      </button>
                    </div>
                  </div>
                  <span role="progressbar" aria-label={`${porcentaje} % de la tarea ${titulo} hecha`} aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100} className="mt-2 block h-2.5 rounded-md bg-borderCustom overflow-hidden">
                    <span className="block h-full bg-brand" style={{ width: `${porcentaje}%` }} />
                  </span>
                  <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2" aria-label="Estado por estudiante">
                    {t.estudiantes.map((e) => (
                      <li key={e.id} className="inline-flex items-center gap-2 text-sm">
                        <span className="font-semibold text-primary">{nombreDe(e.id)}</span>
                        <EtiquetaTarea estado={estadoParaPantalla(e.estado)} />
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        )}
      </Hoja>
    </>
  );
};
