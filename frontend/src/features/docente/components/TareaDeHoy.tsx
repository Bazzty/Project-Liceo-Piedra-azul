import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { useTareasDelCurso } from '@/api/docenteServidor';
import { useCursoStore } from '@/features/docente/useCursoStore';

/** Una línea con la tarea vigente más reciente y cuántos ya la hicieron. */
export const TareaDeHoy: React.FC = () => {
  const cursoId = useCursoStore((s) => s.cursoId);
  const { data: tareas } = useTareasDelCurso(cursoId);
  if (!tareas) return null;

  // Fecha local (no UTC): de tarde-noche en Chile `toISOString` ya marcaría mañana.
  const ahora = new Date();
  const hoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  const tarea = [...tareas].filter((t) => !t.limite || t.limite >= hoy).sort((x, y) => y.creada_at.localeCompare(x.creada_at))[0];
  if (!tarea) return null;

  const hechas = tarea.estudiantes.filter((e) => e.estado === 'hecha').length;
  const titulo = tarea.titulo || 'Tarea';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-borderCustom bg-surface px-4 py-3">
      <p className="flex items-center gap-3 text-sm text-primary">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tinte-azul text-tinte-azul-fuerte">
          <ClipboardCheck className="h-[1.125rem] w-[1.125rem]" aria-hidden />
        </span>
        <span>
          Tarea de hoy: <strong className="font-semibold">{titulo}</strong> · {hechas} de {tarea.estudiantes.length} la hicieron
        </span>
      </p>
      <Link to={ROUTES.profesorActividades} className="text-sm font-medium text-brand hover:text-brand-hover">
        Ver quién falta
      </Link>
    </div>
  );
};
