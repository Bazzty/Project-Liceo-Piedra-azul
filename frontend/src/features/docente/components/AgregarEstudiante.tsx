import React, { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { agregarEstudiante } from '@/api';
import { ROUTES } from '@/app/routes';
import { Hoja } from '@/features/docente/components/Hoja';
import { Button } from '@/shared/ui';

const CAMPO = 'min-h-12 w-full rounded-control border border-borderStrong bg-surface px-4 text-base text-primary focus-visible:border-brand';

/**
 * «Agregar estudiante»: pide solo el nombre y la inicial del apellido (datos mínimos de un menor).
 * Se guarda en el servidor, así lo ven todos los equipos del curso.
 */
export const AgregarEstudiante: React.FC<{ cursoId?: string | null }> = ({ cursoId }) => {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState('');
  const [inicial, setInicial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [agregado, setAgregado] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const campoNombre = useRef<HTMLInputElement>(null);
  const id = useId();

  const abrir = () => {
    setAbierto(true);
    setAgregado(null);
    requestAnimationFrame(() => campoNombre.current?.focus());
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const limpio = nombre.trim();
    if (!limpio) {
      setError('Escribe el nombre.');
      campoNombre.current?.focus();
      return;
    }
    setTrabajando(true);
    setError(null);
    try {
      const alumno = await agregarEstudiante({ nombre: limpio, inicialApellido: inicial.trim() || undefined, cursoId: cursoId ?? undefined });
      setAgregado(`${alumno.nombre}${alumno.apellido ? ` ${alumno.apellido}.` : ''}`);
      setNombre('');
      setInicial('');
      campoNombre.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo agregar al estudiante.');
    } finally {
      setTrabajando(false);
    }
  };

  if (!abierto) {
    return (
      <Button type="button" onClick={abrir} className="self-start">
        <UserPlus className="h-5 w-5" aria-hidden /> Agregar estudiante
      </Button>
    );
  }

  return (
    <Hoja aria-labelledby={`${id}-titulo`} className="w-full">
      <h2 id={`${id}-titulo`} className="font-display text-xl text-primary">Agregar estudiante</h2>
      <p className="mt-1 text-sm text-secondary">
        Solo el nombre y la inicial del apellido: no se piden más datos del niño o la niña.
      </p>
      <form onSubmit={(e) => void enviar(e)} noValidate className="mt-3 grid gap-4 sm:grid-cols-[1fr_13rem_auto_auto] items-end">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-nombre`} className="text-sm font-semibold">Nombre</label>
          <input
            ref={campoNombre}
            id={`${id}-nombre`}
            type="text"
            autoComplete="off"
            maxLength={60}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            aria-invalid={error === 'Escribe el nombre.'}
            className={CAMPO}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-inicial`} className="text-sm font-semibold">
            Inicial del apellido <span className="font-normal text-secondary">(opcional)</span>
          </label>
          <input
            id={`${id}-inicial`}
            type="text"
            autoComplete="off"
            maxLength={1}
            value={inicial}
            onChange={(e) => setInicial(e.target.value.toUpperCase())}
            className={CAMPO}
          />
        </div>
        <Button type="submit" loading={trabajando}>Agregar</Button>
        <Button type="button" variant="ghost" onClick={() => setAbierto(false)}>Cerrar</Button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-statusDanger">{error}</p>}
      {agregado && (
        <p role="status" className="mt-3 rounded-control bg-statusOk-bg px-4 py-3 text-sm font-medium text-statusOk">
          {agregado} quedó en el curso. Su tarjeta para entrar está en{' '}
          <Link to={ROUTES.profesorTarjetas} className="font-semibold underline">Tarjetas de acceso</Link>.
        </p>
      )}
    </Hoja>
  );
};
