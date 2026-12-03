import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { DialogoConfirmar, type OpcionesConfirmar } from '@/shared/ui/DialogoConfirmar';

export type { OpcionesConfirmar };

/**
 * Pregunta con un diálogo propio de la app y responde `true` si se acepta.
 * Reemplaza a `window.confirm`, que muestra la dirección de la página («localhost dice…») y no sigue el estilo del panel.
 * Uso: `if (!(await confirmar('¿Eliminar «El sapo»?', { peligro: true }))) return;`
 */
export function confirmar(mensaje: string, opciones: OpcionesConfirmar = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const contenedor = document.createElement('div');
    contenedor.setAttribute('data-confirmar', '');
    document.body.appendChild(contenedor);
    const raiz = createRoot(contenedor);
    let respondido = false;
    const responder = (si: boolean) => {
      if (respondido) return;
      respondido = true;
      raiz.unmount();
      contenedor.remove();
      resolve(si);
    };
    raiz.render(createElement(DialogoConfirmar, { mensaje, opciones, responder }));
  });
}
