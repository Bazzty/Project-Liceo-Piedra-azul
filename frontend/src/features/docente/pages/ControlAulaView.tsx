import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Monitor, Play, Square } from 'lucide-react';
import { useAlumnos } from '@/api';
import { ROUTES } from '@/app/routes';
import { abrirSesionAula, cerrarSesionAula, sesionAulaVigente, type PasoDeAgenda } from '@/api/alumno';
import { aSesionAulaLocal } from '@/features/acceso/sesionAlumno';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { AdminLayout } from '@/features/docente/AdminLayout';
import { AgendaClase } from '@/features/docente/components/AgendaClase';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { Avatar, Button } from '@/shared/ui';

/** Minutos que dura la clase si la docente no elige otra cosa. */
const MINUTOS_POR_DEFECTO = 90;

/** La agenda de la clase: dos pasos distintos. Si la guardada repite el mismo paso, se usa la de siempre. */
const agendaValida = (agenda: [PasoDeAgenda, PasoDeAgenda]): [PasoDeAgenda, PasoDeAgenda] =>
  agenda[0] !== agenda[1] ? agenda : ['leer', 'hablar'];

/** Control de aula: habilita los computadores del laboratorio y define la agenda visual de la clase. */
export const ControlAulaView: React.FC = () => {
  const navigate = useNavigate();
  const { isClassroomSessionActive, sesionAula, activarSesionAulaDelServidor, desactivarSesionAula } = useAuthStore();
  const alumnos = useAlumnos();
  const cursoId = useCursoStore((s) => s.cursoId);
  const agendaClase = useAjustesStore((s) => s.agendaClase);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La clase es la del servidor: al abrir la pantalla se refleja lo que él tiene para este curso.
  useEffect(() => {
    if (!cursoId) return;
    let vigente = true;
    void sesionAulaVigente(cursoId).then((r) => {
      if (!vigente || !r.ok) return; // sin conexión se deja lo que este computador ya sabía
      if (r.sesion) useAuthStore.getState().activarSesionAulaDelServidor(aSesionAulaLocal(r.sesion));
      else if (useAuthStore.getState().isClassroomSessionActive) useAuthStore.getState().desactivarSesionAula();
    });
    return () => {
      vigente = false;
    };
  }, [cursoId]);

  const activar = async () => {
    if (!cursoId || trabajando) return;
    setTrabajando(true);
    setError(null);
    const [primero, despues] = agendaValida(agendaClase);
    const r = await abrirSesionAula(cursoId, { agendaPrimero: primero, agendaDespues: despues, minutos: MINUTOS_POR_DEFECTO });
    if (r.ok) activarSesionAulaDelServidor(aSesionAulaLocal(r.sesion));
    else setError(r.mensaje);
    setTrabajando(false);
  };

  const terminar = async () => {
    if (trabajando) return;
    setTrabajando(true);
    setError(null);
    // Si este computador no guardó el id de la clase (p. ej. se abrió desde otro), se le pregunta al servidor.
    let id = sesionAula?.id;
    if (!id && cursoId) {
      const r = await sesionAulaVigente(cursoId);
      if (!r.ok) {
        // Sin saber qué clase hay abierta en el servidor no se puede darla por terminada
        setError('No se pudo terminar la clase: revisa la conexión e intenta de nuevo.');
        setTrabajando(false);
        return;
      }
      id = r.sesion?.id;
    }
    // Solo se cierra aquí si el servidor la cerró (o si ya no había ninguna abierta)
    if (!id || (await cerrarSesionAula(id))) desactivarSesionAula();
    else setError('No se pudo terminar la clase: revisa la conexión e intenta de nuevo.');
    setTrabajando(false);
  };

  return (
    <AdminLayout activeSection="aula">
      <EncabezadoPagina
        etiqueta="Laboratorio"
        titulo="Control de aula"
        descripcion="Habilita los computadores por 1,5 horas para que los niños entren con su tarjeta."
      />

      <Hoja className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.09em] text-secondary">Sesión de clases</p>
          <p className="mt-1 font-display text-3xl font-semibold text-primary">
            {isClassroomSessionActive ? (
              <span className="text-statusOk">Activa</span>
            ) : (
              <span className="text-statusWarn">Inactiva</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {isClassroomSessionActive ? (
            <Button variant="danger" size="lg" onClick={() => void terminar()} disabled={trabajando}>
              <Square className="w-5 h-5" aria-hidden /> Terminar la clase
            </Button>
          ) : (
            <Button size="lg" onClick={() => void activar()} disabled={trabajando || !cursoId}>
              <Play className="w-5 h-5" aria-hidden /> Activar la clase (1,5 horas)
            </Button>
          )}
          <Button variant="secondary" size="lg" onClick={() => navigate(ROUTES.aulaAlumnos)}>
            <Monitor className="w-5 h-5" aria-hidden /> Ver mosaico en tiempo real
          </Button>
        </div>
        {error ? (
          <p role="alert" className="basis-full text-sm font-semibold text-statusDanger">
            {error}
          </p>
        ) : !cursoId ? (
          <p className="basis-full text-sm font-semibold text-secondary">Elige un curso para activar la clase.</p>
        ) : null}
      </Hoja>

      <Hoja aria-label="Estudiantes habilitados">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold text-primary">Estudiantes del curso</h2>
          <p className="text-xs text-secondary">{alumnos?.length ?? 0} registrados</p>
        </div>
        <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {(alumnos ?? []).map((a) => (
            <li key={a.id} className="flex items-center gap-3 border border-borderCustom rounded-control px-3 py-2">
              <Avatar nombre={a.nombre} />
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold text-primary truncate">{a.nombre}</p>
                <p className="text-xs font-semibold text-statusOk">● Habilitado</p>
              </div>
            </li>
          ))}
        </ul>
      </Hoja>

      <AgendaClase />
    </AdminLayout>
  );
};
