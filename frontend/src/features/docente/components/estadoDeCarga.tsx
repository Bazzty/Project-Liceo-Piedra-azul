import React from 'react';
import { Button } from '@/shared/ui';

/** «Cargando…» que los lectores de pantalla anuncian sin interrumpir. */
export const Cargando: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="status" className="text-secondary font-semibold">
    {children}
  </p>
);

/** Un fallo al traer datos del servidor: se dice en claro y se puede reintentar. */
export const ErrorDeCarga: React.FC<{ mensaje: string; onReintentar?: () => void }> = ({ mensaje, onReintentar }) => (
  <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-statusDanger bg-statusDanger-bg px-4 py-3 text-sm font-semibold text-statusDanger">
    <span>{mensaje}</span>
    {onReintentar && (
      <Button type="button" variant="secondary" size="sm" onClick={onReintentar}>
        Reintentar
      </Button>
    )}
  </div>
);
