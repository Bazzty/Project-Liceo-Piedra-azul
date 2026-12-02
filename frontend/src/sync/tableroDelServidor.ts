import type { TableroDelServidor, CeldaDelServidor } from '@/api/alumno';
import type { CeldaTablero, Pictograma, Tablero } from '@/types';

const ID_PLANTILLA_GENERAL = 'plantilla-general';

export interface TablerosConvertidos {
  /** El principal y una entrada por carpeta, listos para guardar en Dexie. */
  tableros: Tablero[];
  /** Los dibujos que cita el árbol, por si este navegador no los tiene (los que subió la docente). */
  pictogramas: Pictograma[];
}

const ordenadas = (celdas: CeldaDelServidor[]) => [...celdas].sort((a, b) => a.orden - b.orden);

/**
 * Pasa el árbol que entrega `GET /alumno/tablero` a los tableros que usa la app (uno principal y uno por carpeta).
 * Los ids de las carpetas y celdas no existen en el servidor: se arman a partir del id del principal y el orden.
 * El tablero queda como copia propia del niño (`alumnoId`), con lo cual `tableroPrincipalDe` lo encuentra primero;
 * si el servidor mandó la plantilla general, se marca como copia de ella.
 */
export function aTablerosLocales(arbol: TableroDelServidor, alumnoId: string): TablerosConvertidos {
  const pictogramas = new Map<string, Pictograma>();

  const aCelda = (c: CeldaDelServidor, idTablero: string, destinoTableroId?: string): CeldaTablero => {
    if (c.pictograma && c.imagen && !pictogramas.has(c.pictograma)) {
      pictogramas.set(c.pictograma, { id: c.pictograma, palabra: c.texto_mostrado, categoria: c.categoria, imagenUrl: c.imagen, esFotoReal: false });
    }
    return {
      id: `${idTablero}:${c.orden}`,
      tipo: c.tipo,
      ...(c.pictograma ? { pictogramaId: c.pictograma } : {}),
      textoMostrado: c.texto_mostrado,
      ...(c.texto_hablado ? { textoHablado: c.texto_hablado } : {}),
      categoriaId: c.categoria,
      ...(destinoTableroId ? { destinoTableroId } : {}),
      ...(c.es_nucleo ? { esNucleo: true } : {}),
      ...(c.audio_path ? { audioUrl: c.audio_path, ...(c.audio_texto ? { audioTexto: c.audio_texto } : {}) } : {}),
    };
  };

  const carpetas: Tablero[] = [];
  const celdas = ordenadas(arbol.celdas).map((c) => {
    if (c.tipo !== 'carpeta') return aCelda(c, arbol.id);
    const id = `${arbol.id}:carpeta:${c.orden}`;
    carpetas.push({
      id,
      nombre: c.carpeta?.nombre || c.texto_mostrado,
      esPlantilla: false,
      alumnoId,
      principal: false,
      volverAlElegir: c.carpeta?.volver_al_elegir ?? true,
      celdas: ordenadas(c.carpeta?.celdas ?? []).map((h) => aCelda(h, id)),
    });
    return aCelda(c, arbol.id, id);
  });

  const principal: Tablero = {
    id: arbol.id,
    nombre: arbol.nombre,
    esPlantilla: false,
    alumnoId,
    ...(arbol.es_plantilla ? { copiadoDe: ID_PLANTILLA_GENERAL } : {}),
    principal: true,
    volverAlElegir: arbol.volver_al_elegir,
    celdas,
  };

  return { tableros: [principal, ...carpetas], pictogramas: [...pictogramas.values()] };
}
