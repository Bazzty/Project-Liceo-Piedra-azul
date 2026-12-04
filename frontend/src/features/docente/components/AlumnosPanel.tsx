import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookPlus, ClipboardList, Eye, Palette, Printer, Volume2 } from 'lucide-react';
import { darDeBajaEstudiante, guardarAjustesEstudiante } from '@/api';
import { generarCodigo, mensajeDeError } from '@/api/docenteServidor';
import { ROUTES } from '@/app/routes';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { AgregarEstudiante } from '@/features/docente/components/AgregarEstudiante';
import { EstudiantesDeBaja } from '@/features/docente/components/EstudiantesDeBaja';
import { NuevoCurso } from '@/features/docente/components/NuevoCurso';
import { etiquetaDeCurso, useCursoStore } from '@/features/docente/useCursoStore';
import { ApoyosAlumno } from '@/features/docente/components/ApoyosAlumno';
import { CalmaAlumno } from '@/features/docente/components/CalmaAlumno';
import { ConductaAlumno } from '@/features/docente/components/ConductaAlumno';
import { DibujosAlumno } from '@/features/docente/components/DibujosAlumno';
import { PausasAlumno } from '@/features/docente/components/PausasAlumno';
import { ReconocimientosAlumno } from '@/features/docente/components/ReconocimientosAlumno';
import { HistorialCalma } from '@/features/docente/components/HistorialCalma';
import { BarrasPorDia } from '@/features/docente/components/BarrasPorDia';
import { ResultadosActividades, TareasDelAlumno } from '@/features/docente/components/BloquesActividad';
import { GraficoEvolucion } from '@/features/docente/components/GraficoEvolucion';
import { Cargando, ErrorDeCarga } from '@/features/docente/components/estadoDeCarga';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { CodigoGrande, TarjetaDeAcceso } from '@/features/docente/components/TarjetaDeAcceso';
import { LibroDelCurso } from '@/features/docente/components/LibroDelCurso';
import { formatearFecha } from '@/features/docente/components/format';
import { esPalabraValida } from '@/features/docente/components/palabrasParaPracticar';
import { useFichaAlumno } from '@/features/docente/components/useFichaAlumno';
import { useLibroCurso } from '@/features/docente/components/useLibroCurso';
import { THEMES_CONFIG } from '@/shared/config/themes';
import { VOCES_CONFIG, VOZ_POR_DEFECTO } from '@/shared/config/voces';
import { Button, OptionButton, confirmar } from '@/shared/ui';
import { etiquetaCon } from '@/shared/config/curso';
import { useEtiquetaCurso } from '@/features/docente/useCursoStore';
import type { Alumno, VozId } from '@/types';

const Dato: React.FC<{ etiqueta: string; valor: React.ReactNode; nota?: string }> = ({ etiqueta, valor, nota }) => (
  <div className="px-5 py-3.5">
    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">{etiqueta}</p>
    <p className="mt-1 font-display text-4xl font-semibold leading-none text-primary">{valor}</p>
    {nota && <p className="mt-1 text-xs text-secondary">{nota}</p>}
  </div>
);

/** Ficha de un estudiante: avance por nivel, actividad, sesiones, observaciones y preferencias. */
const FichaAlumno: React.FC<{ alumnoId: string; onVolver: () => void }> = ({ alumnoId, onVolver }) => {
  const nombreCurso = useEtiquetaCurso();
  const navigate = useNavigate();
  const { ficha, error: errorFicha, reintentar } = useFichaAlumno(alumnoId);
  const iniciarSupervision = useAuthStore((s) => s.iniciarSupervision);
  const [codigoNuevo, setCodigoNuevo] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [errorBaja, setErrorBaja] = useState<string | null>(null);
  const [errorAjustes, setErrorAjustes] = useState<string | null>(null);

  // Texto de la nota: lo que escribe la docente o, si no ha escrito, lo guardado
  const notaGuardada = ficha?.alumno.notaDocente ?? '';

  if (errorFicha) return <ErrorDeCarga mensaje={errorFicha} onReintentar={reintentar} />;
  if (!ficha) return <Cargando>Cargando ficha…</Cargando>;
  const { alumno } = ficha;
  // Solo viajan las palabras: ni el nombre ni el id del niño llegan al formulario ni al servidor
  const palabrasParaCuento = ficha.palabrasDificiles.map((p) => p.palabra).filter(esPalabraValida);
  const vozActual = VOCES_CONFIG.find((v) => v.id === alumno.vozId)?.id ?? VOZ_POR_DEFECTO;

  const entrarComoNino = () => {
    iniciarSupervision(alumnoId);
    navigate(ROUTES.menu);
  };

  const regenerarCodigo = async () => {
    if (!(await confirmar(`Se creará un código nuevo para ${alumno.nombre}. El anterior dejará de funcionar. ¿Continuar?`, { aceptar: 'Crear código nuevo', peligro: true }))) return;
    setGenerando(true);
    setErrorCodigo(null);
    try {
      setCodigoNuevo(await generarCodigo(alumnoId));
    } catch (e) {
      setErrorCodigo(mensajeDeError(e, 'No se pudo generar el código.'));
    } finally {
      setGenerando(false);
    }
  };

  const darDeBaja = async () => {
    if (!(await confirmar(`${alumno.nombre} dejará de aparecer en el curso. Su historial queda guardado y puedes reactivarlo después. ¿Dar de baja?`, { aceptar: 'Dar de baja', peligro: true }))) return;
    try {
      await darDeBajaEstudiante(alumnoId);
      onVolver();
    } catch (e) {
      setErrorBaja(e instanceof Error ? e.message : 'No se pudo dar de baja.');
    }
  };

  // Los ajustes del niño viven en el servidor: si no se guardan, la pantalla sigue con lo anterior y se avisa.
  const guardarAjustes = async (cambios: Partial<Alumno>): Promise<boolean> => {
    setErrorAjustes(null);
    try {
      await guardarAjustesEstudiante(alumnoId, cambios);
      return true;
    } catch (e) {
      setErrorAjustes(e instanceof Error ? e.message : 'No se pudieron guardar los ajustes.');
      return false;
    }
  };

  const guardarNota = async () => {
    if (!(await guardarAjustes({ notaDocente: nota ?? notaGuardada }))) return;
    setGuardado(true);
    setTimeout(() => setGuardado(false), 2500);
  };

  return (
    <>
    <div className="flex flex-col gap-5 print:hidden">
      <nav aria-label="Ruta" className="text-sm text-secondary">
        <button type="button" onClick={onVolver} className="inline-flex items-center gap-1.5 min-h-10 font-semibold text-brand hover:text-brand-hover cursor-pointer">
          <ArrowLeft className="w-4 h-4" aria-hidden /> Estudiantes
        </button>{' '}
        / <span className="font-semibold text-primary">{alumno.nombre}</span>
      </nav>

      <header className="flex flex-wrap items-center gap-4">
        <span
          className="w-16 h-16 rounded-full bg-brand/15 border-2 border-brand text-brand font-display text-3xl font-semibold flex items-center justify-center"
          aria-hidden
        >
          {alumno.nombre.charAt(0).toUpperCase()}
        </span>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-primary leading-tight">
            {alumno.nombre} {alumno.apellido}
          </h1>
          <p className="text-sm text-secondary">
            {etiquetaCon(nombreCurso, `Última sesión: ${ficha.ultimoAcceso ? formatearFecha(ficha.ultimoAcceso) : 'sin actividad'}`)}
          </p>
        </div>
        <Button variant="secondary" size="lg" onClick={() => navigate(ROUTES.profesorInforme(alumnoId))}>
          <Printer className="w-5 h-5" aria-hidden /> Informe imprimible
        </Button>
        <Button variant="secondary" size="lg" onClick={() => navigate(`${ROUTES.profesorActividades}?alumno=${alumnoId}`)}>
          <ClipboardList className="w-5 h-5" aria-hidden /> Asignar tarea
        </Button>
        <Button variant="secondary" size="lg" onClick={() => void regenerarCodigo()} disabled={generando}>
          {generando ? 'Generando…' : 'Nueva tarjeta'}
        </Button>
        <Button size="lg" onClick={entrarComoNino}>
          <Eye className="w-5 h-5" aria-hidden /> Entrar como este niño
        </Button>
      </header>

      {errorCodigo && <ErrorDeCarga mensaje={errorCodigo} />}
      {codigoNuevo && (
        <div className="flex flex-col items-start gap-2">
          <CodigoGrande nombre={alumno.nombre} codigo={codigoNuevo} />
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="w-4 h-4" aria-hidden /> Imprimir la tarjeta
          </Button>
        </div>
      )}

      <p className="rounded-control border border-statusInfo bg-statusInfo-bg px-4 py-3 text-sm leading-relaxed text-statusInfo">
        Al <strong>entrar como este niño</strong> verás su pantalla con un aviso visible de modo supervisión, para acompañar su sesión. Lo que hagas ahí
        no se cuenta como actividad del niño.
      </p>

      <Hoja padding={false} aria-label="Indicadores" className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-borderCustom">
        <Dato
          etiqueta="Cuentos leídos"
          valor={
            <>
              {ficha.cuentosCompletados}
              <span className="text-xl text-secondary"> de {ficha.cuentosPublicados}</span>
            </>
          }
        />
        <Dato etiqueta="Palabras escuchadas" valor={ficha.palabrasEscuchadas} />
        <Dato etiqueta="Sesiones esta semana" valor={ficha.sesionesSemana} />
        <Dato etiqueta="Momentos de calma" valor={ficha.calmaSemana} nota="en los últimos 7 días" />
      </Hoja>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5 min-w-0">
          <Hoja>
            <h2 className="font-display text-2xl font-semibold text-primary">Progreso por nivel</h2>
            <ul className="mt-3 flex flex-col gap-3.5">
              {ficha.niveles.map((n) => (
                <li key={n.id} className="grid grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_minmax(0,9rem)] items-center gap-3.5">
                  <span className={`text-sm font-semibold ${n.total === 0 ? 'text-secondary' : 'text-primary'}`}>{n.etiqueta}</span>
                  {n.total === 0 ? (
                    <span className="h-3 rounded-md bg-app border border-dashed border-borderStrong" aria-hidden />
                  ) : (
                    <span
                      role="progressbar"
                      aria-label={`Progreso en ${n.etiqueta}`}
                      aria-valuenow={n.porcentaje}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-3 rounded-md bg-borderCustom overflow-hidden"
                    >
                      <span className="block h-full bg-brand" style={{ width: `${n.porcentaje}%` }} />
                    </span>
                  )}
                  <span className="text-right text-sm text-secondary">
                    {n.total === 0 ? 'Sin contenido aún' : (
                      <>
                        <strong className="text-primary">{n.porcentaje} %</strong> · {n.hechos} de {n.total}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Hoja>

          <Hoja>
            <h2 className="font-display text-2xl font-semibold text-primary">Su evolución</h2>
            <p className="text-xs text-secondary">Comparado consigo mismo, no con el curso</p>
            <div className="mt-3">
              <GraficoEvolucion evolucion={ficha.evolucion} />
            </div>
          </Hoja>

          <Hoja>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-2xl font-semibold text-primary">Juegos y actividades</h2>
              {ficha.sinAyuda !== null && (
                <p className="text-xs text-secondary">
                  Últimas sesiones: <strong className="text-primary">{ficha.sinAyuda} % sin ayuda</strong>
                </p>
              )}
            </div>
            <div className="mt-3">
              <ResultadosActividades resultados={ficha.resultados} palabras={ficha.palabrasDificiles} />
              {palabrasParaCuento.length > 0 && (
                <div className="mt-4 flex flex-col items-start gap-1.5">
                  <Button variant="secondary" onClick={() => navigate(ROUTES.profesorCuentos, { state: { palabrasParaCuento } })}>
                    <BookPlus className="w-4 h-4" aria-hidden /> Crear cuento con estas palabras
                  </Button>
                  <p className="text-xs text-secondary">Solo se envían las palabras a la IA, nunca el nombre del niño.</p>
                </div>
              )}
            </div>
          </Hoja>

          <Hoja>
            <h2 className="font-display text-2xl font-semibold text-primary">Actividad por día</h2>
            <p className="text-xs text-secondary">Lecturas y sesiones de los últimos 7 días</p>
            <BarrasPorDia datos={ficha.actividadPorDia} titulo="Actividad por día" />
          </Hoja>
        </div>

        <div className="flex flex-col gap-5 min-w-0">
          <Hoja>
            <h2 className="font-display text-2xl font-semibold text-primary">Tareas</h2>
            <div className="mt-3">
              <TareasDelAlumno tareas={ficha.tareas} />
            </div>
          </Hoja>

          <Hoja>
            <h2 className="font-display text-2xl font-semibold text-primary">Sesiones recientes</h2>
            {ficha.recientes.length === 0 ? (
              <p className="mt-2 text-sm text-secondary">Aún no hay actividad registrada.</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-3.5">
                {ficha.recientes.map((r) => (
                  <li key={r.id} className="grid grid-cols-[0.9rem_minmax(0,1fr)] gap-3">
                    <span className="w-2.5 h-2.5 mt-1.5 rounded-full bg-brand" aria-hidden />
                    <div>
                      <p className="text-xs text-secondary">
                        {formatearFecha(r.fecha)} · {r.lugar === 'liceo' ? 'Liceo' : 'Casa'}
                      </p>
                      <p className="text-sm text-primary">{r.detalle}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Hoja>

          <Hoja className="flex flex-col gap-2">
            <h2 className="font-display text-2xl font-semibold text-primary">
              <label htmlFor="nota-docente">Observaciones de la docente</label>
            </h2>
            <p className="text-xs text-secondary">Visible solo para el personal del liceo.</p>
            <textarea
              id="nota-docente"
              value={nota ?? notaGuardada}
              onChange={(e) => setNota(e.target.value)}
              rows={4}
              className="w-full rounded-control border border-borderStrong bg-surface p-3 text-sm text-primary resize-none"
            />
            <div className="flex items-center justify-end gap-3">
              {guardado && <span role="status" className="text-sm font-semibold text-statusOk">✓ Nota guardada</span>}
              <Button variant="secondary" size="sm" onClick={guardarNota}>
                Guardar nota
              </Button>
            </div>
          </Hoja>
        </div>
      </div>

      <ApoyosAlumno alumno={alumno} />

      <CalmaAlumno alumno={alumno} />

      <HistorialCalma calma={ficha.calma} nombre={alumno.nombre} />

      <DibujosAlumno alumnoId={alumnoId} nombre={alumno.nombre} />

      <PausasAlumno alumnoId={alumnoId} nombre={alumno.nombre} />

      <ReconocimientosAlumno alumnoId={alumnoId} nombre={alumno.nombre} />

      <ConductaAlumno alumnoId={alumnoId} nombre={alumno.nombre} />

      {errorAjustes && <p role="alert" className="text-sm font-semibold text-statusDanger">{errorAjustes}</p>}

      <Hoja aria-label="Preferencias del niño" className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
            <Palette className="w-5 h-5 text-brand" aria-hidden /> Color del niño
          </h2>
          <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Color del niño">
            {THEMES_CONFIG.map((t) => (
              <OptionButton
                key={t.id}
                selected={alumno.temaId === t.id}
                onClick={() => guardarAjustes({ temaId: t.id })}
                className="flex items-center gap-2 px-3 py-2 font-semibold text-sm"
              >
                <span className="w-5 h-5 rounded-full border-2 border-borderStrong" style={{ backgroundColor: t.colorPreviewHex }} aria-hidden />
                {t.nombre}
              </OptionButton>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-brand" aria-hidden /> Voz del niño
          </h2>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Voz del niño">
            {VOCES_CONFIG.map((v) => (
              <OptionButton
                key={v.id}
                selected={vozActual === v.id}
                onClick={() => guardarAjustes({ vozId: v.id as VozId })}
                className="text-left px-3 py-2"
              >
                <span className="block text-sm font-bold text-primary">{v.nombre}</span>
                <span className="block text-xs text-secondary">{v.descripcion}</span>
              </OptionButton>
            ))}
          </div>
        </div>
      </Hoja>

      <Hoja aria-labelledby="titulo-baja" className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="titulo-baja" className="font-display text-xl text-primary">Dar de baja</h2>
          <p className="text-sm text-secondary">
            Si deja el curso: no se borra nada, solo deja de aparecer. Puedes reactivarlo desde «Ver estudiantes dados de baja».
          </p>
          {errorBaja && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{errorBaja}</p>}
        </div>
        <Button variant="danger" onClick={() => void darDeBaja()}>
          Dar de baja a {alumno.nombre}
        </Button>
      </Hoja>
    </div>
    {codigoNuevo && (
      <div className="hidden print:block max-w-sm">
        <TarjetaDeAcceso nombre={alumno.nombre} codigo={codigoNuevo} />
      </div>
    )}
    </>
  );
};

/** Estudiantes: lista tipo libro del curso y, al abrir uno, su ficha (la URL guarda cuál: ?alumno=id). */
export const AlumnosPanel: React.FC = () => {
  const nombreCurso = useEtiquetaCurso();
  const { libro, error: errorLibro, reintentar: reintentarLibro } = useLibroCurso();
  const puedeAgregar = useAuthStore((st) => st.user?.role === 'admin' || st.user?.role === 'docente');
  const esAdmin = useAuthStore((st) => st.user?.role === 'admin');
  const { cursos, cursoId, cargado, elegir } = useCursoStore();
  const [nuevoCurso, setNuevoCurso] = useState(false);
  // Al crear un curso el panel pasa a mirarlo: se avisa y se ofrece volver al que se estaba viendo.
  const [anteriorId, setAnteriorId] = useState<string | null>(null);
  const [creadoId, setCreadoId] = useState<string | null>(null);
  const anterior = cursos.find((c) => c.id === anteriorId);
  // El aviso es solo de ese momento: al cambiar de curso se borra y no reaparece al volver.
  if (creadoId && creadoId !== cursoId) setCreadoId(null);
  const creado = creadoId ? cursos.find((c) => c.id === creadoId) : undefined;
  const [params, setParams] = useSearchParams();
  const seleccionado = params.get('alumno');

  if (seleccionado) {
    return <FichaAlumno key={seleccionado} alumnoId={seleccionado} onVolver={() => setParams({})} />;
  }

  return (
    <>
      <EncabezadoPagina
        etiqueta={nombreCurso}
        titulo="Estudiantes"
        descripcion="Abre la ficha de cada niño para ver su avance, acompañar su sesión o cambiar su color y voz."
      />
      {puedeAgregar && cargado && cursos.length === 0 && <NuevoCurso primero />}
      {puedeAgregar && cursos.length > 0 && (
        <div className="flex flex-wrap items-start gap-3">
          <AgregarEstudiante key={cursoId} cursoId={cursoId} />
          {!nuevoCurso && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setAnteriorId(cursoId);
                setCreadoId(null);
                setNuevoCurso(true);
              }}
            >
              Nuevo curso
            </Button>
          )}
        </div>
      )}
      {nuevoCurso && (
        <NuevoCurso
          onListo={(curso) => {
            setNuevoCurso(false);
            setCreadoId(curso.id);
          }}
        />
      )}
      {creado && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-tinte-azul px-5 py-4 text-sm font-medium text-primary">
          <p>
            Creaste el curso «{etiquetaDeCurso(creado)}» y ahora lo estás viendo.
            {anterior && ` «${etiquetaDeCurso(anterior)}» y sus estudiantes siguen guardados.`} Para cambiar de curso, usa «Curso» en el menú.
          </p>
          {anterior && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                elegir(anterior.id);
                setCreadoId(null);
              }}
            >
              Volver a {etiquetaDeCurso(anterior)}
            </Button>
          )}
        </div>
      )}
      {errorLibro ? (
        <ErrorDeCarga mensaje={errorLibro} onReintentar={reintentarLibro} />
      ) : !libro ? (
        <Cargando>Cargando estudiantes…</Cargando>
      ) : libro.total === 0 ? (
        <p className="rounded-card bg-tinte-azul px-5 py-4 text-sm font-medium text-primary">
          Aún no hay estudiantes en el curso.{puedeAgregar && ' Usa «Agregar estudiante» para sumar al primero.'}
        </p>
      ) : (
        <LibroDelCurso filas={libro.filas} titulo="Estudiantes del curso" />
      )}
      {cursos.length > 0 && <EstudiantesDeBaja key={cursoId} cursoId={cursoId} puedeReactivar={puedeAgregar} puedeBorrarDatos={esAdmin} />}
    </>
  );
};
