import React, { useState } from 'react';
import { cambiarUnidadesAbiertas } from '@/api/servidor';
import { sincronizarEstudiantes } from '@/api/estudiantes';
import { Hoja } from '@/features/docente/components/Hoja';
import { useCursoActual, useCursoStore } from '@/features/docente/useCursoStore';
import { UNIDADES } from '@/shared/config/unidades';
import { Button } from '@/shared/ui';

/** La docente decide qué unidades de «Leer» ve su curso. El resto aparece con candado y «llega pronto». */
export const UnidadesDeLeer: React.FC = () => {
  const curso = useCursoActual();
  if (!curso) return null;
  // Con otro curso elegido, el formulario parte de cero con las unidades de ese curso.
  return <FormularioUnidades key={curso.id} cursoId={curso.id} abiertas={curso.unidades_abiertas ?? ['u1']} />;
};

const FormularioUnidades: React.FC<{ cursoId: string; abiertas: string[] }> = ({ cursoId, abiertas }) => {
  const [marcadas, setMarcadas] = useState<string[]>(abiertas);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');

  const alternar = (id: string) => {
    setAviso('');
    setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (marcadas.length === 0 || guardando) return;
    setGuardando(true);
    setError('');
    setAviso('');
    try {
      const actualizado = await cambiarUnidadesAbiertas(cursoId, marcadas);
      useCursoStore.setState((s) => ({ cursos: s.cursos.map((c) => (c.id === actualizado.id ? { ...c, ...actualizado } : c)) }));
      // Que el navegador de los niños tenga el valor nuevo.
      await sincronizarEstudiantes(cursoId).catch(() => undefined);
      setAviso('Unidades guardadas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar las unidades.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja aria-label="Unidades de Leer">
      <form onSubmit={guardar} className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className="font-display text-2xl font-semibold text-primary">Unidades de Leer</legend>
          <p className="text-xs text-secondary">Las unidades sin marcar se ven con candado para tu curso. Lo que un niño ya empezó no se le quita.</p>
          <div className="flex flex-wrap gap-2">
            {UNIDADES.map((u, i) => {
              const activa = marcadas.includes(u.id);
              return (
                <label
                  key={u.id}
                  className={`inline-flex items-center gap-2 min-h-10 rounded-control border px-3 text-sm font-semibold cursor-pointer ${activa ? 'border-brand bg-brand/10 text-brand' : 'border-borderStrong text-primary'}`}
                >
                  <input type="checkbox" checked={activa} onChange={() => alternar(u.id)} className="w-4 h-4 accent-[var(--brand)]" />
                  {`Unidad ${i + 1} · ${u.nombre}`}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {aviso && (
            <span role="status" className="text-sm font-semibold text-statusOk">
              ✓ {aviso}
            </span>
          )}
          {error && (
            <span role="alert" className="text-sm font-semibold text-statusDanger">
              {error}
            </span>
          )}
          <Button type="submit" size="lg" disabled={marcadas.length === 0 || guardando}>
            Guardar unidades
          </Button>
        </div>
      </form>
    </Hoja>
  );
};
