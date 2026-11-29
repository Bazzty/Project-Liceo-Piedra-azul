import React, { useState } from 'react';
import { HelpCircle, Palette } from 'lucide-react';
import { SelectorPaleta } from '@/shared/components/SelectorPaleta';
import { Modal } from '@/shared/ui';

const ICONO =
  'inline-flex items-center justify-center min-h-12 min-w-12 rounded-control border-2 border-borderStrong bg-surface text-primary cursor-pointer hover:border-brand transition-colors';

/** Colores y ayuda: controles pequeños y discretos que no compiten con la acción del niño. */
export const AccionesDiscretas: React.FC = () => {
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const [paletaAbierta, setPaletaAbierta] = useState(false);

  return (
    <>
      <nav className="flex items-center gap-2" aria-label="Opciones">
        <button type="button" className={ICONO} onClick={() => setPaletaAbierta(true)}>
          <Palette className="w-5 h-5" aria-hidden />
          <span className="sr-only">Colores</span>
        </button>
        <button type="button" className={ICONO} onClick={() => setAyudaAbierta(true)}>
          <HelpCircle className="w-5 h-5" aria-hidden />
          <span className="sr-only">Ayuda</span>
        </button>
      </nav>

      <Modal isOpen={ayudaAbierta} onClose={() => setAyudaAbierta(false)} title="Ayuda" size="sm">
        <ol className="flex flex-col gap-4 p-2 list-decimal list-inside text-lg font-semibold text-primary">
          <li>Toca al osito para escucharlo.</li>
          <li>Toca los números de tu tarjeta.</li>
          <li>Toca la palomita (✓) para entrar.</li>
        </ol>
      </Modal>

      <SelectorPaleta isOpen={paletaAbierta} onClose={() => setPaletaAbierta(false)} />
    </>
  );
};
