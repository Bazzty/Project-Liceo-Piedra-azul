import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Pencil } from 'lucide-react';
import { useAlumnos, useCuentos } from '@/api';
import { editarEjeCurricular, listarEjesCurriculares, type EjeDelServidor } from '@/api/servidor';
import { Cargando, ErrorDeCarga } from '@/features/docente/components/estadoDeCarga';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { useActividadesDelCurso } from '@/features/docente/components/useActividadesDelCurso';
import { mensajeDeError } from '@/api/docenteServidor';
import { EJES_CURRICULARES, NOMBRE_JUEGO, type EjeCurricular } from '@/shared/config/curriculo';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { Button } from '@/shared/ui';
import { etiquetaCon } from '@/shared/config/curso';
import { useEtiquetaCurso } from '@/features/docente/useCursoStore';
import { NIVELES_CAMINO } from '@/shared/config/niveles';

const idDeNivel = (letra: string) => NIVELES_CAMINO.find((n) => n.letra === letra)?.id;

/** El servidor guarda los niveles por letra; el panel trabaja con los ids locales (los de los cuentos). */
const aEjeLocal = (e: EjeDelServidor): EjeCurricular => ({
  id: e.id,
  eje: e.eje,
  oa: e.oa,
  texto: e.texto,
  verificado: e.verificado,
  niveles: e.niveles.map(idDeNivel).filter((id): id is string => Boolean(id)),
  juegos: e.juegos,
});

const CAMPO = 'w-full rounded-control border border-borderStrong bg-surface px-3 py-2 text-sm text-primary';

/** Formulario para corregir un eje (PIE o administración). */
const EditorEje: React.FC<{ eje: EjeCurricular; onGuardado: (e: EjeCurricular) => void; onCancelar: () => void }> = ({ eje, onGuardado, onCancelar }) => {
  const [nombre, setNombre] = useState(eje.eje);
  const [oa, setOa] = useState(eje.oa ?? '');
  const [texto, setTexto] = useState(eje.texto);
  const [verificado, setVerificado] = useState(eje.verificado);
  const [niveles, setNiveles] = useState(eje.niveles);
  const [juegos, setJuegos] = useState(eje.juegos);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const alternar = (lista: string[], valor: string) => (lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return setError('Escribe el nombre del eje.');
    if (!texto.trim()) return setError('Escribe el objetivo.');
    if (niveles.length === 0) return setError('Elige al menos un nivel.');
    setError(null);
    setGuardando(true);
    try {
      const guardado = await editarEjeCurricular(eje.id, {
        eje: nombre.trim(),
        oa: oa.trim() || null,
        texto: texto.trim(),
        verificado,
        niveles: NIVELES_CAMINO.filter((n) => niveles.includes(n.id)).map((n) => n.letra),
        juegos: Object.keys(NOMBRE_JUEGO).filter((j) => juegos.includes(j)),
      });
      onGuardado(aEjeLocal(guardado));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate aria-label={`Editar ${eje.eje}`} className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_10rem]">
        <label className="text-xs font-semibold text-primary">
          Eje
          <input type="text" maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} className={`mt-1 ${CAMPO}`} />
        </label>
        <label className="text-xs font-semibold text-primary">
          Número de OA <span className="font-normal text-secondary">(opcional)</span>
          <input type="text" maxLength={20} placeholder="OA 3" value={oa} onChange={(e) => setOa(e.target.value)} className={`mt-1 ${CAMPO}`} />
        </label>
      </div>
      <label className="text-xs font-semibold text-primary">
        Objetivo
        <textarea maxLength={600} rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} className={`mt-1 ${CAMPO}`} />
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold text-primary">
        <input type="checkbox" checked={verificado} onChange={(e) => setVerificado(e.target.checked)} className="h-5 w-5" />
        Es el texto oficial de las Bases Curriculares
      </label>
      <fieldset>
        <legend className="text-xs font-semibold text-primary">Niveles donde se trabaja</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {NIVELES_CAMINO.map((n) => (
            <label key={n.id} className="flex items-center gap-1.5 text-sm text-primary">
              <input type="checkbox" checked={niveles.includes(n.id)} onChange={() => setNiveles((l) => alternar(l, n.id))} className="h-5 w-5" />
              Nivel {n.letra} · {n.nombre}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-xs font-semibold text-primary">Juegos</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {Object.entries(NOMBRE_JUEGO).map(([clave, etiqueta]) => (
            <label key={clave} className="flex items-center gap-1.5 text-sm text-primary">
              <input type="checkbox" checked={juegos.includes(clave)} onChange={() => setJuegos((l) => alternar(l, clave))} className="h-5 w-5" />
              {etiqueta}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-sm font-semibold text-statusDanger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
      </div>
    </form>
  );
};

/** Cobertura curricular: qué objetivos de Lenguaje Verbal trabaja cada nivel y cuánto del curso ya lo recorrió. */
export const CurriculoPanel: React.FC = () => {
  const nombreCurso = useEtiquetaCurso();
  const alumnos = useAlumnos();
  const cuentos = useCuentos();
  const idsDelCurso = useMemo(() => (alumnos ?? []).map((a) => a.id ?? '').filter(Boolean), [alumnos]);
  // Quién terminó qué cuento lo sabe el servidor: se pide la actividad de cada niño del curso.
  const { porEstudiante, cargando, error: errorProgreso } = useActividadesDelCurso(idsDelCurso);
  const user = useAuthStore((s) => s.user);
  const puedeEditar = user?.role === 'admin' || !!user?.revisaCuentos;
  // Sin servidor se muestra la propuesta incluida en la app (y no se puede editar).
  const [ejes, setEjes] = useState<EjeCurricular[] | null>(null);
  const [delServidor, setDelServidor] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);

  const cargar = useCallback(() => {
    listarEjesCurriculares().then(
      (lista) => {
        setEjes(lista.map(aEjeLocal));
        setDelServidor(true);
      },
      () => {
        setEjes(EJES_CURRICULARES);
        setDelServidor(false);
      },
    );
  }, []);
  useEffect(cargar, [cargar]);

  if (!alumnos || !cuentos || !ejes || cargando) return <Cargando>Cargando…</Cargando>;

  const publicados = cuentos.filter((c) => c.estado === 'publicado');
  const completados = new Set(
    [...porEstudiante].flatMap(([alumnoId, a]) => a.progresos.filter((p) => p.completado).map((p) => `${alumnoId}|${p.cuento}`)),
  );

  return (
    <>
      <EncabezadoPagina
        etiqueta={etiquetaCon(nombreCurso, 'Lenguaje Verbal')}
        titulo="Cobertura curricular"
        descripcion="Qué objetivos de aprendizaje trabaja cada parte de la aplicación y cuánto del curso ya la ha recorrido."
      />

      <p className="flex items-start gap-2 rounded-control border border-statusWarn bg-statusWarn-bg px-4 py-3 text-sm leading-relaxed text-statusWarn">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
        <span>
          <strong>Propuesta por verificar.</strong> Solo el texto del OA 3 está comprobado con una fuente oficial. El resto son descripciones del eje con
          nuestras palabras: el equipo del PIE debe confirmarlas y ponerles su número de OA según las Bases Curriculares de la Educación Parvularia
          (curriculumnacional.cl).
          {puedeEditar && delServidor && ' Puedes corregir cada eje con «Editar».'}
        </span>
      </p>
      {errorProgreso && <ErrorDeCarga mensaje={`${mensajeDeError(errorProgreso, 'No se pudo cargar el avance del curso.')} El avance puede verse incompleto.`} />}
      {!delServidor && (
        <p role="status" className="text-sm text-secondary">
          Sin conexión con el servidor: se muestra la propuesta incluida en la app y no se puede editar.
        </p>
      )}

      <ul className="flex flex-col gap-5">
        {ejes.map((eje) => {
          const delEje = publicados.filter((c) => eje.niveles.includes(c.nivelId));
          const posibles = delEje.length * alumnos.length;
          const hechos = delEje.reduce((t, c) => t + alumnos.filter((a) => completados.has(`${a.id}|${c.id}`)).length, 0);
          const porcentaje = posibles > 0 ? Math.round((hechos / posibles) * 100) : 0;
          return (
            <li key={eje.id}>
              <Hoja>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">
                      {eje.oa ? `${eje.oa} · Lenguaje Verbal` : 'Lenguaje Verbal · número de OA por confirmar'}
                    </p>
                    <h2 className="font-display text-2xl font-semibold text-primary">{eje.eje}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-0.5 text-xs font-semibold ${eje.verificado ? 'bg-statusOk-bg text-statusOk' : 'bg-statusWarn-bg text-statusWarn'}`}
                    >
                      {eje.verificado ? <CheckCircle2 className="w-4 h-4" aria-hidden /> : <AlertTriangle className="w-4 h-4" aria-hidden />}
                      {eje.verificado ? 'Texto oficial' : 'Por verificar'}
                    </span>
                    {puedeEditar && delServidor && editando !== eje.id && (
                      <Button variant="secondary" size="sm" onClick={() => setEditando(eje.id)} aria-label={`Editar ${eje.eje}`}>
                        <Pencil className="w-4 h-4" aria-hidden /> Editar
                      </Button>
                    )}
                  </div>
                </div>
                {editando === eje.id ? (
                  <div className="mt-3">
                    <EditorEje
                      eje={eje}
                      onCancelar={() => setEditando(null)}
                      onGuardado={(nuevo) => {
                        setEjes((l) => l?.map((x) => (x.id === nuevo.id ? nuevo : x)) ?? l);
                        setEditando(null);
                      }}
                    />
                  </div>
                ) : (
                <>
                <p className="mt-2 text-sm leading-relaxed text-primary">{eje.texto}</p>

                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <div>
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">Dónde se trabaja</p>
                    <ul className="mt-1.5 flex flex-wrap gap-2">
                      {eje.niveles.map((id) => {
                        const nivel = NIVELES_CAMINO.find((n) => n.id === id);
                        const cantidad = publicados.filter((c) => c.nivelId === id).length;
                        return (
                          <li key={id} className="rounded-sm bg-app border border-borderCustom px-2.5 py-1 text-sm font-semibold text-primary">
                            Nivel {nivel?.letra} · {nivel?.nombre} <span className="font-normal text-secondary">({cantidad})</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div>
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">Juegos</p>
                    <ul className="mt-1.5 flex flex-wrap gap-2">
                      {eje.juegos.map((j) => (
                        <li key={j} className="rounded-sm bg-brand/10 px-2.5 py-1 text-sm font-semibold text-brand">
                          {NOMBRE_JUEGO[j]}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">Avance del curso</p>
                    <span
                      role="progressbar"
                      aria-label={`${porcentaje} % del curso ha recorrido ${eje.eje}`}
                      aria-valuenow={porcentaje}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="mt-2.5 block h-3 rounded-md bg-borderCustom overflow-hidden"
                    >
                      <span className="block h-full bg-brand" style={{ width: `${porcentaje}%` }} />
                    </span>
                    <p className="mt-1 text-sm text-secondary">
                      <strong className="text-primary">{porcentaje} %</strong> · {hechos} de {posibles} lecturas
                    </p>
                  </div>
                </div>
                </>
                )}
              </Hoja>
            </li>
          );
        })}
      </ul>
    </>
  );
};
