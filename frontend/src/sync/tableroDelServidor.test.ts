import { describe, expect, it } from 'vitest';
import type { CeldaDelServidor, TableroDelServidor } from '@/api/alumno';
import { aTablerosLocales } from '@/sync/tableroDelServidor';

const celda = (orden: number, extra: Partial<CeldaDelServidor> = {}): CeldaDelServidor => ({
  orden,
  tipo: 'palabra',
  pictograma: `pic-${orden}`,
  imagen: `/pictogramas/arasaac/p${orden}.png`,
  texto_mostrado: `Palabra ${orden}`,
  texto_hablado: null,
  categoria: 'basicas',
  es_nucleo: false,
  audio_path: null,
  audio_texto: null,
  ...extra,
});

const arbol = (extra: Partial<TableroDelServidor> = {}): TableroDelServidor => ({
  id: 'tab-1',
  nombre: 'Mi tablero',
  es_plantilla: false,
  volver_al_elegir: false,
  actualizado_at: '2026-12-02T10:00:00Z',
  celdas: [
    celda(2, { es_nucleo: true, texto_hablado: 'Quiero más', audio_path: '/audio/mas.mp3', audio_texto: 'Quiero más' }),
    celda(1),
    {
      ...celda(3, { tipo: 'carpeta', pictograma: null, imagen: null, texto_mostrado: 'Comida', categoria: 'necesidades' }),
      carpeta: { nombre: 'Comida', volver_al_elegir: true, celdas: [celda(2, { pictograma: 'pic-pan', imagen: '/p/pan.png', texto_mostrado: 'Pan' }), celda(1, { pictograma: 'pic-agua', imagen: null, texto_mostrado: 'Agua' })] },
    },
  ],
  ...extra,
});

describe('aTablerosLocales', () => {
  const { tableros, pictogramas } = aTablerosLocales(arbol(), 'est-1');
  const [principal, carpeta] = tableros;

  it('arma un tablero principal y uno por carpeta, del niño', () => {
    expect(tableros).toHaveLength(2);
    expect(principal).toMatchObject({ id: 'tab-1', nombre: 'Mi tablero', alumnoId: 'est-1', principal: true, esPlantilla: false, volverAlElegir: false });
    expect(principal.copiadoDe).toBeUndefined();
    expect(carpeta).toMatchObject({ id: 'tab-1:carpeta:3', nombre: 'Comida', alumnoId: 'est-1', principal: false, volverAlElegir: true });
  });

  it('ordena las celdas por su orden y convierte los campos', () => {
    expect(principal.celdas.map((c) => c.textoMostrado)).toEqual(['Palabra 1', 'Palabra 2', 'Comida']);
    expect(principal.celdas[1]).toEqual({
      id: 'tab-1:2',
      tipo: 'palabra',
      pictogramaId: 'pic-2',
      textoMostrado: 'Palabra 2',
      textoHablado: 'Quiero más',
      categoriaId: 'basicas',
      esNucleo: true,
      audioUrl: '/audio/mas.mp3',
      audioTexto: 'Quiero más',
    });
  });

  it('la celda carpeta apunta al tablero de su carpeta, que lleva sus palabras ordenadas', () => {
    const entrada = principal.celdas.find((c) => c.tipo === 'carpeta');
    expect(entrada).toMatchObject({ destinoTableroId: carpeta.id, categoriaId: 'necesidades' });
    expect(entrada?.pictogramaId).toBeUndefined();
    expect(carpeta.celdas.map((c) => c.textoMostrado)).toEqual(['Agua', 'Pan']);
    expect(carpeta.celdas.every((c) => c.tipo === 'palabra')).toBe(true);
  });

  it('entrega los dibujos que cita (con imagen) para que este navegador los conozca', () => {
    expect(pictogramas.map((p) => p.id).sort()).toEqual(['pic-1', 'pic-2', 'pic-pan']);
    expect(pictogramas.find((p) => p.id === 'pic-pan')).toMatchObject({ palabra: 'Pan', imagenUrl: '/p/pan.png', esFotoReal: false });
  });

  it('si el servidor mandó la plantilla general, el principal queda como copia de ella', () => {
    const [p] = aTablerosLocales(arbol({ es_plantilla: true }), 'est-1').tableros;
    expect(p.copiadoDe).toBe('plantilla-general');
  });

  it('sin carpeta ni celdas deja un principal vacío', () => {
    const r = aTablerosLocales(arbol({ celdas: [] }), 'est-1');
    expect(r.tableros).toHaveLength(1);
    expect(r.tableros[0].celdas).toEqual([]);
  });
});
