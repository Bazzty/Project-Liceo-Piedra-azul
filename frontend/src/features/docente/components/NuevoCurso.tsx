import React, { useId, useState } from 'react';
import { Hoja } from '@/features/docente/components/Hoja';
import { useCursoStore } from '@/features/docente/useCursoStore';
import type { CursoDelServidor } from '@/api/servidor';
import { NOMBRE_CURSO } from '@/shared/config/curso';
import { Button } from '@/shared/ui';

const CAMPO = 'min-h-12 w-full rounded-control border border-borderStrong bg-surface px-4 text-base text-primary focus-visible:border-brand';

/** Crea un curso (nombre y año) para separar a los estudiantes de cada curso y de cada año. */
export const NuevoCurso: React.FC<{ primero?: boolean; onListo?: (curso: CursoDelServidor) => void }> = ({ primero = false, onListo }) => {
  const crear = useCursoStore((s) => s.crear);
  const [nombre, setNombre] = useState(primero ? NOMBRE_CURSO : '');
  const [anio, setAnio] = useState(String(new Date().getFullYear()));
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const id = useId();

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return setError('Escribe el nombre del curso.');
    setTrabajando(true);
    setError(null);
    try {
      const curso = await crear({ nombre: nombre.trim(), anio: Number(anio) });
      onListo?.(curso);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el curso.');
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <Hoja aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="font-display text-xl text-primary">{primero ? 'Crea tu curso' : 'Nuevo curso'}</h2>
      <p className="mt-1 text-sm text-secondary">
        {primero
          ? 'Antes de agregar estudiantes, indica el curso y el año. Así cada curso y cada año quedan separados.'
          : 'Cada curso tiene su propia lista de estudiantes, su semestre y su calendario.'}
      </p>
      <form onSubmit={(e) => void enviar(e)} noValidate className="mt-3 grid gap-4 sm:grid-cols-[1fr_8rem_auto] items-end">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-nombre`} className="text-sm font-semibold">Nombre del curso</label>
          <input id={`${id}-nombre`} type="text" maxLength={60} placeholder="Kínder A" value={nombre} onChange={(e) => setNombre(e.target.value)} className={CAMPO} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-anio`} className="text-sm font-semibold">Año</label>
          <input id={`${id}-anio`} type="number" inputMode="numeric" min={2020} max={2100} value={anio} onChange={(e) => setAnio(e.target.value)} className={CAMPO} />
        </div>
        <Button type="submit" loading={trabajando}>Crear curso</Button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-statusDanger">{error}</p>}
    </Hoja>
  );
};
