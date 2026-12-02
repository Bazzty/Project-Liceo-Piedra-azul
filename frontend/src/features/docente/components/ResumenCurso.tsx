import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '@/app/routes';
import { AvatarAlumno } from '@/features/docente/components/AvatarAlumno';
import { TareaDeHoy } from '@/features/docente/components/TareaDeHoy';
import { CalendarioCurso } from '@/features/docente/components/CalendarioCurso';
import { LibroDelCurso } from '@/features/docente/components/LibroDelCurso';
import { BarrasPorDia } from '@/features/docente/components/BarrasPorDia';
import { EncabezadoPagina } from '@/features/docente/components/Hoja';
import { UMBRALES } from '@/features/docente/components/umbrales';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { etiquetaCon } from '@/shared/config/curso';
import { useEtiquetaCurso } from '@/features/docente/useCursoStore';
import { Cargando, ErrorDeCarga } from '@/features/docente/components/estadoDeCarga';
import { useLibroCurso, type EstadoAlumno } from '@/features/docente/components/useLibroCurso';

const CRITERIOS_AVISO = `Avisan si pasan ${UMBRALES.diasSinEntrar} días sin entrar, si hay ${UMBRALES.diasActivosMinimos} día o menos de actividad en la semana, si menos del ${UMBRALES.porcentajeSinAyudaBajo} % de los juegos sale sin ayuda o si hay tareas vencidas. Criterios provisionales.`;

const TINTE_NOTA: Record<EstadoAlumno, string> = {
  sin_actividad: 'bg-tinte-coral',
  nuevo: 'bg-tinte-azul',
  atencion: 'bg-tinte-ambar',
  al_dia: 'bg-tinte-verde',
};

const saludo = () => {
  const hora = new Date().getHours();
  return hora >= 6 && hora < 12 ? 'Buenos días' : hora >= 12 && hora < 20 ? 'Buenas tardes' : 'Buenas noches';
};

const Dato: React.FC<{ etiqueta: string; valor: React.ReactNode; nota?: React.ReactNode; tinte: string }> = ({ etiqueta, valor, nota, tinte }) => (
  <div className={`rounded-card px-5 py-4 ${tinte}`}>
    <p className="text-sm font-medium text-primary/70">{etiqueta}</p>
    <p className="mt-2 font-display text-5xl leading-none text-primary">{valor}</p>
    {nota && <p className="mt-2 text-xs font-medium text-primary/70">{nota}</p>}
  </div>
);

/** Resumen del curso como "libro de clases": un vistazo a cada estudiante y a quién apoyar primero. */
export const ResumenCurso: React.FC = () => {
  const nombreCurso = useEtiquetaCurso();
  const { libro, error, reintentar } = useLibroCurso();
  const usuario = useAuthStore((st) => st.user);
  const [verTodas, setVerTodas] = useState(false);
  const [verSemana, setVerSemana] = useState(false);
  if (error) return <ErrorDeCarga mensaje={error} onReintentar={reintentar} />;
  if (!libro) return <Cargando>Cargando resumen…</Cargando>;

  const hoy = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const fecha = hoy.charAt(0).toUpperCase() + hoy.slice(1);
  const requierenApoyo = libro.filas.filter((f) => f.motivos.length > 0).length;
  const diferencia = libro.cuentosSemanaAnterior === null ? null : libro.cuentosSemana - libro.cuentosSemanaAnterior;

  if (libro.total === 0) {
    return (
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
        <EncabezadoPagina
          etiqueta={etiquetaCon(nombreCurso, fecha)}
          titulo={`${saludo()}, ${usuario?.nombre ?? 'profesora'}`}
        />
        <p className="rounded-card bg-tinte-azul px-5 py-4 text-sm font-medium text-primary">
          Aún no hay estudiantes.{' '}
          <Link to={ROUTES.profesorEstudiantes} className="font-semibold text-brand underline hover:text-brand-hover">
            Agrégalos en Estudiantes.
          </Link>
        </p>
        </div>
        <aside aria-label="Calendario del curso" className="w-full max-w-md xl:max-w-none">
          <CalendarioCurso />
        </aside>
      </div>
    );
  }

  return (
    <>
      {/* El calendario es alto: ocupa dos filas para que lo que sigue suba a su lado y no quede un hueco.
          En pantallas angostas queda entre los indicadores y «Para mirar hoy». */}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem] xl:grid-rows-[auto_1fr]">
      <div className="flex min-w-0 flex-col gap-5">
      <EncabezadoPagina
        etiqueta={etiquetaCon(nombreCurso, fecha)}
        titulo={`${saludo()}, ${usuario?.nombre ?? 'profesora'}`}
        descripcion={
          <>
            Hoy entraron <strong>{libro.leyeronHoy} de {libro.total}</strong> estudiantes.{' '}
            {requierenApoyo === 0 ? (
              'Todos van al día.'
            ) : (
              <strong className="text-statusWarn">
                {requierenApoyo} {requierenApoyo === 1 ? 'requiere' : 'requieren'} apoyo esta semana.
              </strong>
            )}
          </>
        }
      />

      <div aria-label="Indicadores de la semana" role="group" className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3">
        <Dato
          tinte="bg-tinte-azul"
          etiqueta="Activos esta semana"
          valor={
            <>
              {libro.activosSemana}
              <span className="text-2xl text-secondary"> / {libro.total}</span>
            </>
          }
        />
        <Dato
          tinte="bg-tinte-ambar"
          etiqueta="Cuentos terminados esta semana"
          valor={libro.cuentosSemana}
          nota={diferencia === null ? undefined : diferencia === 0 ? 'Igual que la semana pasada' : `${diferencia > 0 ? '▲' : '▼'} ${Math.abs(diferencia)} ${diferencia > 0 ? 'más' : 'menos'} que la semana pasada`}
        />
        <Dato tinte="bg-tinte-moca" etiqueta="Sesiones esta semana" valor={libro.sesionesSemana} nota="un día con actividad = una sesión" />
        <Dato
          tinte="bg-tinte-verde"
          etiqueta="Momentos de calma"
          valor={libro.calmaSemana}
          nota={libro.calmaHoy === null ? 'esta semana' : `esta semana · ${libro.calmaHoy} hoy`}
        />
      </div>
      </div>
      <aside aria-label="Calendario del curso" className="w-full max-w-md xl:col-start-2 xl:row-start-1 xl:row-span-2 xl:max-w-none">
        <CalendarioCurso />
      </aside>

      <div className="flex min-w-0 flex-col gap-5 xl:col-start-1">
      <section aria-label="Para mirar hoy" className="flex flex-col gap-3">
        <div>
          <h2 className="font-display text-xl text-primary">Para mirar hoy</h2>
          <p className="text-sm text-secondary">Quién necesita apoyo primero.</p>
          <details className="mt-1 text-sm text-secondary">
            <summary className="inline-flex min-h-9 items-center cursor-pointer font-medium text-brand hover:text-brand-hover">
              ¿Cómo se eligen?
            </summary>
            <p className="mt-1 max-w-prose leading-relaxed">{CRITERIOS_AVISO}</p>
          </details>
        </div>
        {libro.notas.length === 0 ? (
          <p className="rounded-card bg-tinte-verde px-5 py-4 text-sm font-medium text-tinte-verde-fuerte">Todo en orden: nadie necesita apoyo especial hoy.</p>
        ) : (
          <ol className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {libro.notas.slice(0, verTodas ? undefined : 3).map((nota, i) => {
              const alumno = libro.filas.find((f) => f.alumno.id === nota.alumnoId)?.alumno;
              return (
                <li key={nota.alumnoId ?? i} className={`rounded-card p-4 flex flex-col gap-2 ${TINTE_NOTA[nota.estado]}`}>
                  <div className="flex items-center gap-3">
                    {alumno && <AvatarAlumno nombre={alumno.nombre} url={alumno.avatarUrl} />}
                    <h3 className="text-base font-semibold text-primary leading-snug">{nota.titulo}</h3>
                  </div>
                  <ul className="flex flex-col gap-1" aria-label={`Motivos de ${nota.titulo}`}>
                    {nota.motivos.map((m, j) => (
                      <li key={m} className={`flex gap-2 text-sm leading-snug text-primary ${j === 0 ? 'font-semibold' : ''}`}>
                        <span aria-hidden className="mt-[0.45em] h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
                        <span>{m.charAt(0).toUpperCase() + m.slice(1)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm leading-snug text-primary/80">{nota.consejo}</p>
                  {nota.alumnoId && (
                    <div className="mt-auto pt-1 flex flex-wrap gap-2">
                      <Link
                        to={`${ROUTES.profesorActividades}?alumno=${nota.alumnoId}`}
                        className="inline-flex items-center min-h-9 rounded-control bg-brand px-3 text-sm font-medium text-onBrand hover:bg-brand-hover"
                      >
                        Asignar refuerzo
                      </Link>
                      <Link
                        to={`${ROUTES.profesorEstudiantes}?alumno=${nota.alumnoId}`}
                        className="inline-flex items-center min-h-9 rounded-control bg-white/70 px-3 text-sm font-medium text-primary hover:bg-white"
                      >
                        Abrir ficha
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {libro.notas.length > 3 && (
          <button type="button" onClick={() => setVerTodas(!verTodas)} className="self-start text-sm font-medium text-brand hover:text-brand-hover cursor-pointer">
            {verTodas ? 'Ver menos' : `Ver todos (${libro.notas.length})`}
          </button>
        )}
      </section>

      <TareaDeHoy />
      </div>
      </div>

      <LibroDelCurso
        filas={libro.filas}
        pie={
          <>
            <button
              type="button"
              onClick={() => setVerSemana(!verSemana)}
              aria-expanded={verSemana}
              aria-controls="actividad-semana"
              className="inline-flex min-h-9 items-center text-sm font-medium text-brand hover:text-brand-hover cursor-pointer"
            >
              {verSemana ? 'Ocultar cuentos por día' : 'Ver cuentos por día de la semana'}
            </button>
            {verSemana && (
              <div id="actividad-semana" className="mt-3 max-w-xl">
                <h3 className="font-display text-lg text-primary">Cuentos por día</h3>
                <BarrasPorDia datos={libro.cuentosPorDia} titulo="Cuentos leídos por día" />
              </div>
            )}
          </>
        }
      />
    </>
  );
};
