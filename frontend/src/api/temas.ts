import { useEffect, useState } from 'react';
import type { Tema } from '@/types';
import { listarTemas } from './servidor';

/** Los temas casi no cambian: se piden una vez por sesión de la pestaña y se reutilizan en todas las pantallas. */
let pedido: Promise<Tema[]> | null = null;

const traerTemas = (): Promise<Tema[]> => {
  pedido ??= Promise.resolve()
    .then(() => listarTemas())
    .catch((error: unknown) => {
      // Sin conexión o sin sesión: se vuelve a intentar la próxima vez que se pida.
      pedido = null;
      throw error;
    });
  return pedido;
};

/** Olvida los temas guardados (para las pruebas). */
export const olvidarTemas = () => {
  pedido = null;
};

/**
 * Los temas del servidor. Mientras llegan, o si no hay conexión, devuelve una lista vacía: las pantallas
 * siguen funcionando con los temas que ya traen los cuentos.
 */
export function useTemas(): Tema[] {
  const [temas, setTemas] = useState<Tema[]>([]);
  useEffect(() => {
    let vigente = true;
    traerTemas()
      .then((lista) => vigente && setTemas(lista))
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, []);
  return temas;
}

/** Junta los temas del servidor con los que ya traen los cuentos (sin repetir), ordenados por nombre. */
export function unirTemas(...listas: Tema[][]): Tema[] {
  const porId = new Map<string, Tema>();
  listas.flat().forEach((t) => porId.set(t.id, t));
  return [...porId.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
