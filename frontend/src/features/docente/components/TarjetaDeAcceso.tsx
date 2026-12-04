import React from 'react';

/** Una tarjeta lista para recortar: solo nombre de pila y código (sin apellido ni foto, por privacidad). */
export const TarjetaDeAcceso: React.FC<{ nombre: string; codigo: string }> = ({ nombre, codigo }) => (
  <div className="border-[1.5px] border-dashed border-borderStrong rounded-md p-1.5 flex break-inside-avoid">
    <div className="flex-1 border border-borderCustom rounded-[0.3rem] overflow-hidden flex flex-col bg-surface">
      <div className="bg-brand text-onBrand px-3 py-1.5 text-[0.7rem] font-bold">Leer para Todos · Liceo Piedra Azul</div>
      <div className="flex-1 flex items-center gap-3 px-3 py-3">
        <span
          className="w-11 h-11 shrink-0 rounded-full bg-brand/15 border-2 border-brand text-brand font-display text-xl font-semibold flex items-center justify-center"
          aria-hidden
        >
          {nombre.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="font-display text-xl font-semibold text-primary truncate">{nombre}</p>
          <div className="mt-1.5 flex gap-1">
            <span className="sr-only">{`Código: ${codigo.split('').join(' ')}`}</span>
            {codigo.split('').map((d, i) => (
              <span
                key={i}
                aria-hidden
                className="w-6 h-[1.9rem] rounded-[5px] border-[1.5px] border-brand text-primary text-lg font-bold flex items-center justify-center"
              >
                {d}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  </div>
);

export const AVISO_DE_CODIGO = 'Este código se muestra solo ahora. Si se pierde, genera uno nuevo (el anterior deja de funcionar).';

/** El código recién generado, en grande, para leerlo y entregarlo. Solo se ve en este momento. */
export const CodigoGrande: React.FC<{ nombre: string; codigo: string }> = ({ nombre, codigo }) => (
  <div role="status" className="rounded-card border-2 border-brand bg-surface px-5 py-4 flex flex-col gap-2">
    <p className="text-sm font-semibold text-primary">Código de {nombre}</p>
    <p className="font-display text-6xl font-semibold tracking-[0.3em] text-primary">
      <span className="sr-only">{codigo.split('').join(' ')}</span>
      <span aria-hidden>{codigo}</span>
    </p>
    <p className="text-sm font-semibold text-statusWarn">{AVISO_DE_CODIGO}</p>
  </div>
);
