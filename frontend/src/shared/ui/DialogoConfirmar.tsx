import React from 'react';
import { Button } from '@/shared/ui/Button';
import { Modal } from '@/shared/ui/Modal';

export interface OpcionesConfirmar {
  /** Título del diálogo. */
  titulo?: string;
  /** Texto del botón que acepta (por defecto «Sí, continuar»). */
  aceptar?: string;
  /** Texto del botón que cancela (por defecto «Cancelar»). */
  cancelar?: string;
  /** Marca la acción como destructiva (botón rojo). */
  peligro?: boolean;
}

/** Diálogo de confirmación del panel (lo abre `confirmar`). */
export const DialogoConfirmar: React.FC<{ mensaje: string; opciones: OpcionesConfirmar; responder: (si: boolean) => void }> = ({
  mensaje,
  opciones,
  responder,
}) => (
  <Modal isOpen title={opciones.titulo ?? 'Confirmar'} onClose={() => responder(false)} size="sm">
    <p className="text-base leading-relaxed text-primary">{mensaje}</p>
    <div className="mt-6 flex flex-wrap justify-end gap-3">
      <Button variant="secondary" onClick={() => responder(false)} data-autofoco>
        {opciones.cancelar ?? 'Cancelar'}
      </Button>
      <Button variant={opciones.peligro ? 'danger' : 'primary'} onClick={() => responder(true)}>
        {opciones.aceptar ?? 'Sí, continuar'}
      </Button>
    </div>
  </Modal>
);

