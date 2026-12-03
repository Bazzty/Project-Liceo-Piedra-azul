import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { DialogoConfirmar, type OpcionesConfirmar } from '@/shared/ui/DialogoConfirmar';

export type { OpcionesConfirmar };

/** Cómo responder al diálogo abierto, si hay uno. Solo puede haber uno a la vez. */
let abierto: ((si: boolean) => void) | null = null;

/**
 * Pregunta con un diálogo propio de la app y responde `true` si se acepta.
 * Reemplaza a `window.confirm`, que muestra la dirección de la página («localhost dice…») y no sigue el estilo del panel.
 * Uso: `if (!(await confirmar('¿Eliminar «El sapo»?', { peligro: true }))) return;`
 *
 * A diferencia de `window.confirm` no bloquea la página: si ya hay un diálogo abierto (un doble clic), la segunda
 * pregunta responde `false` al instante, así una acción nunca se ejecuta dos veces.
 */
export function confirmar(mensaje: string, opciones: OpcionesConfirmar = {}): Promise<boolean> {
  if (abierto) return Promise.resolve(false);
  return new Promise((resolve) => {
    const contenedor = document.createElement('div');
    contenedor.setAttribute('data-confirmar', '');
    document.body.appendChild(contenedor);
    const raiz = createRoot(contenedor);
    const responder = (si: boolean) => {
      if (abierto !== responder) return;
      abierto = null;
      raiz.unmount();
      contenedor.remove();
      resolve(si);
    };
    abierto = responder;
    raiz.render(createElement(DialogoConfirmar, { mensaje, opciones, responder }));
  });
}

/**
 * Cierra el diálogo abierto como si se cancelara. El diálogo vive fuera del árbol de la app: sin esto quedaría
 * encima de otra pantalla al navegar o al vencer la sesión, y aceptarlo ejecutaría una acción fuera de lugar.
 */
export function cancelarConfirmaciones(): void {
  abierto?.(false);
}
