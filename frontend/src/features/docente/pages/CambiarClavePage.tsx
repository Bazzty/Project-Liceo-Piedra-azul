import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/app/routes';
import { cambiarClave } from '@/api/servidor';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { AdminLayout } from '@/features/docente/AdminLayout';

const LARGO_MINIMO = 10;
const CAMPO =
  'min-h-12 w-full rounded-control border border-borderStrong bg-surface px-4 text-base text-primary focus-visible:border-brand';

/** Cambio de contraseña: obligatorio con una contraseña temporal, disponible siempre para el personal. */
export const CambiarClavePage: React.FC = () => {
  const navigate = useNavigate();
  const marcarClaveCambiada = useAuthStore((s) => s.marcarClaveCambiada);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const alEnviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    if (!actual) return setError('Escribe tu contraseña actual.');
    if (nueva.length < LARGO_MINIMO) return setError(`La contraseña nueva debe tener al menos ${LARGO_MINIMO} caracteres.`);
    if (nueva !== repetida) return setError('Las contraseñas nuevas no coinciden.');
    setError('');
    setGuardando(true);
    try {
      await cambiarClave(actual, nueva, repetida);
      marcarClaveCambiada();
      navigate(ROUTES.profesorPanel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <AdminLayout activeSection="dashboard">
      <form onSubmit={(e) => void alEnviar(e)} noValidate className="max-w-md flex flex-col gap-5" aria-labelledby="titulo-clave">
        <h1 id="titulo-clave" className="font-display text-3xl font-semibold tracking-tight">
          Cambiar contraseña
        </h1>
        {error && (
          <p role="alert" className="rounded-control border border-statusDanger bg-statusDanger-bg px-4 py-3 text-sm font-semibold text-statusDanger">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="clave-actual" className="text-sm font-semibold">Contraseña actual</label>
          <input id="clave-actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} className={CAMPO} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="clave-nueva" className="text-sm font-semibold">Contraseña nueva</label>
          <input id="clave-nueva" type="password" autoComplete="new-password" aria-describedby="ayuda-clave" value={nueva} onChange={(e) => setNueva(e.target.value)} className={CAMPO} />
          <p id="ayuda-clave" className="text-xs text-secondary">Mínimo {LARGO_MINIMO} caracteres.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="clave-repetida" className="text-sm font-semibold">Repite la contraseña nueva</label>
          <input id="clave-repetida" type="password" autoComplete="new-password" value={repetida} onChange={(e) => setRepetida(e.target.value)} className={CAMPO} />
        </div>
        <button
          type="submit"
          disabled={guardando}
          className="min-h-[3.25rem] rounded-control bg-brand text-onBrand text-base font-bold cursor-pointer hover:bg-brand-hover transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
        >
          {guardando ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </form>
    </AdminLayout>
  );
};
