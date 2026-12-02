import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { claves, mensajeDeError, useGuardarTablero, useRestablecerTablero, useTableroDelNino, useTableroPlantilla, type TableroDelServidor } from '@/api/docenteServidor';
import type { Conjunto } from '@/features/tablero/edicionTablero';
import { arbolDeConjunto, conjuntoDeArbol } from '@/features/tablero/editor/arbolDelServidor';

/** Qué se está editando: la plantilla (solo administración) o el tablero de un niño. */
export type Destino = { tipo: 'plantilla' } | { tipo: 'alumno'; alumnoId: string };

export interface ConjuntoEditable {
  conjunto: Conjunto;
  /** Solo en un niño: `true` si ya tiene tablero propio guardado; `false` si sigue usando la plantilla. */
  copiaPropia: boolean;
}

interface Cargado extends ConjuntoEditable {
  /** La respuesta del servidor de la que salió: así se sabe si sigue siendo la del tablero que se mira. */
  fuente: TableroDelServidor;
}

/**
 * El tablero que la docente va a editar, traído del servidor al abrirlo. Lo que cambia vive aquí (`fijar`) y se
 * guarda entero (`guardar`, uno tras otro, para que el último cambio sea el que queda). Un niño sin tablero propio
 * recibe la plantilla; su primer cambio le crea el suyo.
 */
export function useTableroEditable(destino: Destino | null) {
  const alumnoId = destino?.tipo === 'alumno' ? destino.alumnoId : null;
  const delNino = useTableroDelNino(alumnoId);
  const plantilla = useTableroPlantilla(destino?.tipo === 'plantilla');
  const consulta = destino?.tipo === 'plantilla' ? plantilla : delNino;
  const cliente = useQueryClient();
  const guardarTablero = useGuardarTablero();
  const restablecerTablero = useRestablecerTablero();
  const [cargado, setCargado] = useState<Cargado | null>(null);
  const cola = useRef<Promise<unknown>>(Promise.resolve());

  // Cada respuesta nueva del servidor reemplaza lo que se mostraba (se ajusta durante el dibujo, sin efectos).
  const datos = destino ? consulta.data : undefined;
  if (datos && cargado?.fuente !== datos) {
    setCargado({ fuente: datos, conjunto: conjuntoDeArbol(datos), copiaPropia: destino?.tipo === 'alumno' && datos.es_plantilla !== true });
  }
  const editable: ConjuntoEditable | undefined = datos && cargado?.fuente === datos ? cargado : undefined;

  /** Deja a la vista un cambio (aún sin guardar, o recién deshecho). */
  const fijar = useCallback((conjunto: Conjunto, copiaPropia?: boolean) => {
    setCargado((c) => (c ? { ...c, conjunto, copiaPropia: copiaPropia ?? c.copiaPropia } : c));
  }, []);

  /** Guarda el tablero completo. Si el servidor lo rechaza, lanza un error con la explicación. */
  const guardar = useCallback(
    (conjunto: Conjunto): Promise<void> => {
      const tablero = arbolDeConjunto(conjunto);
      const hecho = cola.current.catch(() => undefined).then(() => guardarTablero.mutateAsync({ estudianteId: alumnoId, tablero }));
      cola.current = hecho;
      return hecho.then(() => undefined);
    },
    [alumnoId, guardarTablero],
  );

  /** Borra el tablero propio del niño: vuelve a la plantilla (y la trae de nuevo). */
  const restablecer = useCallback(async () => {
    if (!alumnoId) return;
    await restablecerTablero.mutateAsync(alumnoId);
    // Con la plantilla ya traída de nuevo, el editor muestra esa. (La respuesta puede ser idéntica a la que ya había,
    // y entonces no basta con esperar a que cambie.)
    const nueva = cliente.getQueryData<TableroDelServidor>(claves.tableroDelNino(alumnoId));
    if (nueva) setCargado({ fuente: nueva, conjunto: conjuntoDeArbol(nueva), copiaPropia: nueva.es_plantilla === false });
  }, [alumnoId, cliente, restablecerTablero]);

  return {
    editable,
    cargando: Boolean(destino) && consulta.isPending,
    error: consulta.error ? mensajeDeError(consulta.error, 'No se pudo cargar el tablero.') : null,
    reintentar: () => void consulta.refetch(),
    fijar,
    guardar,
    restablecer,
  };
}
