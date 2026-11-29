// Debe ir antes que Dexie: pone una IndexedDB en memoria (jsdom no trae una).
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { sembrarContenido } from '@/mocks/seed';
import { CUENTOS_UNIDADES } from '@/mocks/cuentosUnidades';
import { CUENTOS_VOCALES } from '@/mocks/cuentosVocales';
import { CUENTOS_PALABRAS } from '@/mocks/cuentosPalabras';
import { CUENTOS_KINDER } from '@/mocks/cuentosKinder';
import { AUDIO_FONEMAS, AUDIO_PALABRAS, AUDIO_PICTOGRAMAS, PNG_ARASAAC, sinTildes } from '@/mocks/recursosExistentes';
import { UNIDADES, UNIDAD_DE_CUENTO } from '@/shared/config/unidades';

const TABLAS = ['alumnos', 'niveles', 'pictogramas', 'cuentos', 'progresos', 'registros', 'misCuentos', 'categorias', 'tableros'] as const;

// Archivos reales de /public (sin tipos de node: mismo método que audiosPorTexto.test.ts)
const ARCHIVOS = new Set(
  Object.keys(import.meta.glob(['/public/audio/**/*.mp3', '/public/pictogramas/arasaac/*.png'])).map((ruta) => ruta.replace('/public', '')),
);
const existe = (url: string) => ARCHIVOS.has(url);

const FUNCIONALES = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'es', 'y', 'yo', 'mi', 'me', 'en', 'a', 'no']);
const NOMBRES_PROPIOS = new Set(['tito', 'lola', 'mimi']);
const VOCALES = 'aeiou';

const palabrasDe = (texto: string) =>
  sinTildes(texto)
    .replace(/[¡!¿?.,;:]/g, '')
    .split(/\s+/)
    .filter(Boolean);

/**
 * Archivos de contenido VIEJO (no creado en este cambio) que aún no existen en /public. Vacía a propósito:
 * si el test de archivos falla por contenido viejo, se anota aquí con su motivo.
 */
const EXCEPCIONES_ARCHIVOS: string[] = [];

describe('contenido de las unidades de Leer', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await Promise.all(TABLAS.map((t) => db.table(t).clear()));
  });

  it('los cuentos de unidad solo usan letras ya vistas, palabras frecuentes o nombres propios', () => {
    UNIDADES.forEach((u, i) => {
      const cuento = CUENTOS_UNIDADES.find((c) => c.id === `cuento-${u.id}`);
      expect(cuento, `falta cuento-${u.id}`).toBeDefined();
      const permitidas = new Set([...VOCALES, ...UNIDADES.slice(0, i + 1).flatMap((x) => x.consonantes)]);
      for (const pagina of cuento!.paginas) {
        for (const p of pagina.palabras) {
          for (const w of palabrasDe(p.texto)) {
            const ok = FUNCIONALES.has(w) || NOMBRES_PROPIOS.has(w) || [...w].every((l) => permitidas.has(l));
            expect(ok, `«${w}» (${cuento!.id}) no es decodificable en ${u.id}`).toBe(true);
          }
        }
      }
    });
  });

  it('cada oración de cuento-uN tiene de 2 a 4 palabras y 3 páginas', () => {
    for (const u of UNIDADES) {
      const cuento = CUENTOS_UNIDADES.find((c) => c.id === `cuento-${u.id}`)!;
      expect(cuento.paginas).toHaveLength(3);
      for (const pagina of cuento.paginas) {
        const n = palabrasDe(pagina.textoCompleto).length;
        expect(pagina.palabras).toHaveLength(n);
        expect(n, pagina.textoCompleto).toBeGreaterThanOrEqual(2);
        expect(n, pagina.textoCompleto).toBeLessThanOrEqual(4);
      }
    }
  });

  it('las listas estáticas de archivos coinciden con /public', () => {
    for (const f of AUDIO_FONEMAS) expect(existe(`/audio/fonemas/${f}.mp3`), `fonemas/${f}`).toBe(true);
    for (const f of AUDIO_PICTOGRAMAS) expect(existe(`/audio/pictogramas/${f}.mp3`), `pictogramas/${f}`).toBe(true);
    for (const f of Object.values(AUDIO_PALABRAS)) expect(existe(`/audio/palabras/${f}.mp3`), `palabras/${f}`).toBe(true);
    for (const f of PNG_ARASAAC) expect(existe(`/pictogramas/arasaac/${f}.png`), `png ${f}`).toBe(true);
  });

  it('todo audio sembrado existe y todo pictograma existe o tiene clave', async () => {
    await sembrarContenido();
    const cuentos = await db.cuentos.toArray();
    expect(cuentos.length).toBeGreaterThan(0);
    const rotos: string[] = [];
    const revisar = (id: string | undefined, url: string | undefined, que: string) => {
      if (url && !existe(url) && !EXCEPCIONES_ARCHIVOS.includes(url)) rotos.push(`${id} ${que}: ${url}`);
    };
    for (const c of cuentos) {
      for (const pagina of c.paginas ?? []) {
        revisar(c.id, pagina.audioPaginaUrl, 'audioPaginaUrl');
        for (const p of pagina.palabras) {
          revisar(c.id, p.audioUrl, `audioUrl «${p.texto}»`);
          for (const s of p.silabas ?? []) revisar(c.id, s.audioUrl, `silaba «${s.texto}»`);
          if (p.pictogramaUrl && !existe(p.pictogramaUrl) && !p.clave && !EXCEPCIONES_ARCHIVOS.includes(p.pictogramaUrl)) {
            rotos.push(`${c.id} pictograma sin clave «${p.texto}»: ${p.pictogramaUrl}`);
          }
        }
      }
    }
    expect(rotos).toEqual([]);
  });

  it('no hay ids repetidos y todo id de UNIDAD_DE_CUENTO existe tras sembrar', async () => {
    const ids = [...CUENTOS_UNIDADES, ...CUENTOS_VOCALES, ...CUENTOS_PALABRAS, ...CUENTOS_KINDER].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);

    await sembrarContenido();
    const faltan: string[] = [];
    for (const id of Object.keys(UNIDAD_DE_CUENTO)) if (!(await db.cuentos.get(id))) faltan.push(id);
    expect(faltan).toEqual([]);
  });

  it('todo el contenido nuevo queda publicado', async () => {
    await sembrarContenido();
    for (const c of CUENTOS_UNIDADES) expect((await db.cuentos.get(c.id!))?.estado).toBe('publicado');
  });

  it('sembrar dos veces deja la misma cantidad y no pisa lo editado', async () => {
    await sembrarContenido();
    await db.cuentos.update('vocal-a', { titulo: 'Título editado' });
    await db.cuentos.update('vocal-a-2', { titulo: 'Otro editado' });
    await db.cuentos.update('silabas-m', { titulo: 'Sílabas editadas' });
    const primera = await db.cuentos.count();
    await sembrarContenido();
    expect(await db.cuentos.count()).toBe(primera);
    expect((await db.cuentos.get('vocal-a'))?.titulo).toBe('Título editado');
    expect((await db.cuentos.get('vocal-a-2'))?.titulo).toBe('Otro editado');
    expect((await db.cuentos.get('silabas-m'))?.titulo).toBe('Sílabas editadas');
  });
});
