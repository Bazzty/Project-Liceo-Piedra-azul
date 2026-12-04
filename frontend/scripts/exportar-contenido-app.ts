/**
 * Exporta el contenido que trae la app (cuentos, categorías y pictogramas del tablero) a un JSON que el servidor
 * carga en una migración. Corre la siembra real sobre un IndexedDB en memoria y vuelca lo que quedó.
 * Uso: npm run exportar:contenido  (escribe backend/database/data/contenido-app.json)
 */
import 'fake-indexeddb/auto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../src/db/db';
import { sembrarContenido } from '../src/mocks/seed';
import { ID_PLANTILLA_GENERAL } from '../src/features/tablero/plantillaGeneral';
import type { CeldaTablero, Tablero } from '../src/types';

const salida = resolve(dirname(fileURLToPath(import.meta.url)), '../../backend/database/data/contenido-app.json');

await sembrarContenido();

const niveles = new Map((await db.niveles.toArray()).map((n) => [n.id, n.codigo]));
const cuentos = (await db.cuentos.toArray())
	.filter((c) => c.estado === 'publicado' && c.id)
	.sort((a, b) => (a.id as string).localeCompare(b.id as string))
	.map((c) => {
		const nivel = niveles.get(c.nivelId);
		if (!nivel) throw new Error(`Cuento ${c.id}: nivel ${c.nivelId} desconocido`);
		return {
			clave_app: c.id,
			titulo: c.titulo,
			descripcion: c.descripcion || null,
			nivel_codigo: nivel,
			orden: c.orden ?? null,
			contenido: { paginas: c.paginas, ...(c.portadaUrl ? { portadaUrl: c.portadaUrl } : {}) },
		};
	});

const categorias = (await db.categorias.toArray())
	.sort((a, b) => a.orden - b.orden)
	.map((c) => ({ clave_app: c.id, nombre: c.nombre, color: c.color, orden: c.orden }));

const pictogramas = (await db.pictogramas.toArray())
	.filter((p) => p.id && !/^(arasaac|foto)-/.test(p.id))
	.sort((a, b) => (a.id as string).localeCompare(b.id as string))
	.map((p) => ({
		clave_app: p.id,
		palabra: p.palabra,
		categoria_clave: p.categoria,
		origen: p.esFotoReal ? 'foto' : 'propio',
		arasaac_id: null,
		imagen_path: p.imagenUrl,
		alt_text: `Pictograma de ${p.palabra}`,
		audio_path: p.audioUrl ?? null,
	}));

// Plantilla general del tablero como árbol: el principal con sus carpetas. Los pictogramas se citan por su clave de la app.
const tableros = await db.tableros.toArray();
const principal = tableros.find((t) => t.id === ID_PLANTILLA_GENERAL);
if (!principal) throw new Error('No hay plantilla general del tablero');
const porId = new Map<string, Tablero>(tableros.map((t) => [t.id, t]));
const celda = (c: CeldaTablero, orden: number) => ({
	orden,
	tipo: c.tipo,
	pictograma: c.pictogramaId ?? null,
	texto_mostrado: c.textoMostrado,
	texto_hablado: c.textoHablado ?? null,
	categoria: c.categoriaId,
	es_nucleo: Boolean(c.esNucleo),
});
const plantilla = {
	nombre: principal.nombre,
	volver_al_elegir: principal.volverAlElegir ?? true,
	celdas: principal.celdas.map((c, i) => {
		if (c.tipo !== 'carpeta') return celda(c, i + 1);
		const destino = c.destinoTableroId ? porId.get(c.destinoTableroId) : undefined;
		if (!destino) throw new Error(`Carpeta ${c.id}: destino desconocido`);
		return {
			...celda(c, i + 1),
			carpeta: {
				nombre: destino.nombre,
				volver_al_elegir: destino.volverAlElegir ?? true,
				celdas: destino.celdas.map((d, j) => celda(d, j + 1)),
			},
		};
	}),
};

mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, JSON.stringify({ cuentos, categorias, pictogramas, plantilla }, null, 2) + '\n');
console.log(`cuentos=${cuentos.length} categorias=${categorias.length} pictogramas=${pictogramas.length} -> ${salida}`);
