import React, { useState } from 'react';

/** Imagen de pictograma con respaldo (si no carga, muestra la inicial de la palabra). */
export const PictoImg: React.FC<{ src?: string; alt: string; className?: string }> = ({
  src,
  alt,
  className = 'w-11 h-11',
}) => {
  const [error, setError] = useState(false);
  if (!src || error) {
    return (
      <div
        className={`${className} rounded-xl bg-app border border-borderCustom flex items-center justify-center text-secondary font-black shrink-0`}
        aria-label={alt}
      >
        {alt.charAt(0).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      onError={() => setError(true)}
      className={`${className} rounded-xl bg-white border border-borderCustom object-contain p-0.5 shrink-0`}
    />
  );
};
