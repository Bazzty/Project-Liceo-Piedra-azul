import { describe, expect, it } from 'vitest';
import type { TableroDelServidor } from '@/api/docenteServidor';
import { agregarCelda, nuevaCeldaPalabra, quitarCelda } from '@/features/tablero/edicionTablero';
import { arbolDeConjunto, conjuntoDeArbol, ID_PRINCIPAL } from '@/features/tablero/editor/arbolDelServidor';

const arbol: TableroDelServidor = {
  id: 7,
  nombre: 'Tablero de Ana',
  es_plantilla: false,
  volver_al_elegir: false,
  actualizado_at: '2026-12-01T10:00:00Z',
  celdas: [
    { orden: 1, tipo: 'palabra', pictograma: 'yo', imagen: '/p/yo.png', texto_mostrado: 'yo', categoria: 'personas', es_nucleo: true },
    { orden: 2, tipo: 'palabra', pictograma: 'agua', texto_mostrado: 'agua', texto_hablado: 'quiero agua', categoria: 'necesidades', audio_path: '/audio-generado/a.mp3', audio_texto: 'quiero agua' },
    {
      orden: 3,
      tipo: 'carpeta',
      pictograma: 'comida',
      texto_mostrado: 'Comida',
      categoria: 'objetos',
      carpeta: {
        nombre: 'Comida',
        volver_al_elegir: true,
        celdas: [
          { orden: 1, tipo: 'palabra', pictograma: 'pan', texto_mostrado: 'pan', categoria: 'objetos' },
          { orden: 2, tipo: 'palabra', pictograma: 'leche', texto_mostrado: 'leche', categoria: 'objetos' },
        ],
      },
    },
  ],
};

/** Lo que el servidor debería recibir de vuelta: el mismo árbol sin los campos que solo existen en respuestas. */
const paraGuardar = () => ({
  nombre: 'Tablero de Ana',
  volver_al_elegir: false,
  celdas: [
    { orden: 1, tipo: 'palabra', pictograma: 'yo', texto_mostrado: 'yo', categoria: 'personas', es_nucleo: true },
    { orden: 2, tipo: 'palabra', pictograma: 'agua', texto_mostrado: 'agua', texto_hablado: 'quiero agua', categoria: 'necesidades', audio_path: '/audio-generado/a.mp3', audio_texto: 'quiero agua' },
    {
      orden: 3,
      tipo: 'carpeta',
      pictograma: 'comida',
      texto_mostrado: 'Comida',
      categoria: 'objetos',
      carpeta: {
        nombre: 'Comida',
        volver_al_elegir: true,
        celdas: [
          { orden: 1, tipo: 'palabra', pictograma: 'pan', texto_mostrado: 'pan', categoria: 'objetos' },
          { orden: 2, tipo: 'palabra', pictograma: 'leche', texto_mostrado: 'leche', categoria: 'objetos' },
        ],
      },
    },
  ],
});

describe('árbol del servidor ↔ conjunto del editor', () => {
  it('convierte el árbol en un principal con sus carpetas', () => {
    const { principal, carpetas } = conjuntoDeArbol(arbol);

    expect(principal).toMatchObject({ id: ID_PRINCIPAL, nombre: 'Tablero de Ana', principal: true, esPlantilla: false, volverAlElegir: false });
    expect(principal.celdas.map((c) => c.textoMostrado)).toEqual(['yo', 'agua', 'Comida']);
    expect(principal.celdas[0]).toMatchObject({ pictogramaId: 'yo', categoriaId: 'personas', esNucleo: true });
    expect(principal.celdas[1]).toMatchObject({ textoHablado: 'quiero agua', audioUrl: '/audio-generado/a.mp3', audioTexto: 'quiero agua' });
    expect(carpetas).toHaveLength(1);
    expect(principal.celdas[2].destinoTableroId).toBe(carpetas[0].id);
    expect(carpetas[0].celdas.map((c) => c.textoMostrado)).toEqual(['pan', 'leche']);
  });

  it('ida y vuelta: el mismo árbol vuelve igual (sin lo que solo trae la respuesta)', () => {
    expect(arbolDeConjunto(conjuntoDeArbol(arbol))).toEqual(paraGuardar());
  });

  it('numera las celdas desde 1 según el orden del editor, también después de quitar una', () => {
    const conjunto = conjuntoDeArbol(arbol);
    const sinAgua = quitarCelda(conjunto, ID_PRINCIPAL, conjunto.principal.celdas[1].id);
    const conOtra = agregarCelda(sinAgua, conjunto.carpetas[0].id, nuevaCeldaPalabra({ pictogramaId: 'queso', textoMostrado: 'queso', categoriaId: 'objetos' }));

    const guardado = arbolDeConjunto(conOtra);

    expect(guardado.celdas.map((c) => c.orden)).toEqual([1, 2]);
    expect(guardado.celdas[1].carpeta?.celdas.map((c) => [c.orden, c.texto_mostrado])).toEqual([[1, 'pan'], [2, 'leche'], [3, 'queso']]);
  });

  it('«siempre a la vista» no viaja en las palabras de una carpeta, y un audio sin su texto no se envía', () => {
    const conjunto = conjuntoDeArbol(arbol);
    const dentro = agregarCelda(conjunto, conjunto.carpetas[0].id, { ...nuevaCeldaPalabra({ pictogramaId: 'sal', textoMostrado: 'sal', categoriaId: 'objetos', esNucleo: true }), audioUrl: '/a.mp3' });

    const celdas = arbolDeConjunto(dentro).celdas[2].carpeta?.celdas ?? [];

    expect(celdas.at(-1)).toEqual({ orden: 3, tipo: 'palabra', pictograma: 'sal', texto_mostrado: 'sal', categoria: 'objetos' });
  });

  it('una carpeta cuyo tablero no se encuentra se envía vacía, con su nombre', () => {
    const conjunto = conjuntoDeArbol(arbol);
    const huerfana = { ...conjunto, carpetas: [] };

    expect(arbolDeConjunto(huerfana).celdas[2].carpeta).toEqual({ nombre: 'Comida', volver_al_elegir: true, celdas: [] });
  });
});
