import type { CeldaDelServidor, TableroDelServidor, TableroParaGuardar } from '@/api/docenteServidor';
import type { Conjunto } from '@/features/tablero/edicionTablero';
import type { CeldaTablero, Tablero } from '@/types';

/** Id del tablero principal dentro del editor: el servidor no numera los tableros, el editor sí. */
export const ID_PRINCIPAL = 'tablero-principal';

const idDeCarpeta = (orden: number) => `carpeta-${orden}`;
const idDeCelda = (tableroId: string, orden: number) => `${tableroId}/celda-${orden}`;

const porOrden = (celdas: CeldaDelServidor[]) => [...celdas].sort((a, b) => a.orden - b.orden);

const aCeldaLocal = (c: CeldaDelServidor, id: string, destinoTableroId?: string): CeldaTablero => ({
  id,
  tipo: c.tipo,
  ...(c.pictograma ? { pictogramaId: c.pictograma } : {}),
  textoMostrado: c.texto_mostrado,
  ...(c.texto_hablado ? { textoHablado: c.texto_hablado } : {}),
  categoriaId: c.categoria,
  ...(destinoTableroId ? { destinoTableroId } : {}),
  ...(c.es_nucleo ? { esNucleo: true } : {}),
  ...(c.audio_path ? { audioUrl: c.audio_path, ...(c.audio_texto ? { audioTexto: c.audio_texto } : {}) } : {}),
});

/** El árbol del servidor (un tablero con carpetas dentro de sus celdas) como lo edita el editor: un principal y sus carpetas. */
export function conjuntoDeArbol(arbol: TableroDelServidor): Conjunto {
  const esPlantilla = arbol.es_plantilla === true;
  const carpetas: Tablero[] = [];
  const celdas = porOrden(arbol.celdas).map((c) => {
    if (c.tipo !== 'carpeta') return aCeldaLocal(c, idDeCelda(ID_PRINCIPAL, c.orden));
    const tableroId = idDeCarpeta(c.orden);
    carpetas.push({
      id: tableroId,
      nombre: c.carpeta?.nombre ?? c.texto_mostrado,
      esPlantilla,
      principal: false,
      volverAlElegir: c.carpeta?.volver_al_elegir ?? true,
      celdas: porOrden(c.carpeta?.celdas ?? []).map((p) => ({ ...aCeldaLocal(p, idDeCelda(tableroId, p.orden)), esNucleo: undefined })).map(sinIndefinidos),
    });
    return aCeldaLocal(c, idDeCelda(ID_PRINCIPAL, c.orden), tableroId);
  });
  return {
    principal: { id: ID_PRINCIPAL, nombre: arbol.nombre, esPlantilla, principal: true, volverAlElegir: arbol.volver_al_elegir, celdas },
    carpetas,
  };
}

const sinIndefinidos = (celda: CeldaTablero): CeldaTablero =>
  Object.fromEntries(Object.entries(celda).filter(([, v]) => v !== undefined)) as unknown as CeldaTablero;

const aCeldaDelServidor = (c: CeldaTablero, orden: number, enPrincipal: boolean): CeldaDelServidor => ({
  orden,
  tipo: c.tipo,
  ...(c.pictogramaId ? { pictograma: c.pictogramaId } : {}),
  texto_mostrado: c.textoMostrado,
  ...(c.textoHablado ? { texto_hablado: c.textoHablado } : {}),
  categoria: c.categoriaId,
  // «Siempre a la vista» solo vale para palabras del tablero principal
  ...(enPrincipal && c.tipo === 'palabra' && c.esNucleo ? { es_nucleo: true } : {}),
  // El servidor exige el texto del audio si hay audio
  ...(c.audioUrl && c.audioTexto ? { audio_path: c.audioUrl, audio_texto: c.audioTexto } : {}),
});

/** Lo que se envía al servidor para guardar lo que la docente dejó en el editor (cada celda numerada desde 1). */
export function arbolDeConjunto(conjunto: Conjunto): TableroParaGuardar {
  const { principal, carpetas } = conjunto;
  return {
    nombre: principal.nombre,
    volver_al_elegir: principal.volverAlElegir ?? true,
    celdas: principal.celdas.map((c, i) => {
      const celda = aCeldaDelServidor(c, i + 1, true);
      if (c.tipo !== 'carpeta') return celda;
      const tablero = carpetas.find((t) => t.id === c.destinoTableroId);
      return {
        ...celda,
        carpeta: {
          nombre: tablero?.nombre ?? c.textoMostrado,
          volver_al_elegir: tablero?.volverAlElegir ?? true,
          celdas: (tablero?.celdas ?? []).filter((p) => p.tipo === 'palabra').map((p, j) => aCeldaDelServidor(p, j + 1, false)),
        },
      };
    }),
  };
}
