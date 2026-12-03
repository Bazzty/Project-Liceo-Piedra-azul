import { db } from '@/db/db';
import type { Cuento, CuentoPagina, CuentoPalabra, Silaba } from '@/types';
import { PNG_ARASAAC, audioDeFonema, audioDePalabra, sinTildes } from '@/mocks/recursosExistentes';

/* ============================================================
   Contenido de las unidades de Leer (u1…u5): familias silábicas, actividades de una palabra y un
   cuento corto por unidad. Solo se enlazan audios y dibujos que existen (ver recursosExistentes.ts):
   lo que falta usa la voz del dispositivo o se busca en ARASAAC con `clave`. Los audios pendientes
   están en scripts/audios.leer-pendientes.json.
   ============================================================ */

const ahora = () => new Date().toISOString();
const dibujo = (archivo: string) => `/pictogramas/arasaac/${archivo}.png`;
const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Sílaba tocable. Sin fonema grabado no lleva audioUrl: la app usa la voz del dispositivo. */
const silaba = (texto: string): Silaba => {
	const audioUrl = audioDeFonema(texto);
	return { texto: texto.toUpperCase(), ...(audioUrl ? { audioUrl } : {}) };
};

/** Palabra con dibujo y sílabas («ma-má»). `clave` solo si el png no existe todavía. */
const palabraConSilabas = (palabra: string, partes: string): CuentoPalabra => {
	const archivo = sinTildes(palabra);
	const audio = audioDePalabra(archivo);
	return {
		texto: capitalizar(palabra),
		pictogramaUrl: dibujo(archivo),
		...(PNG_ARASAAC.has(archivo) ? {} : { clave: archivo }),
		...(audio ? { audioUrl: audio } : {}),
		silabas: partes.split('-').map(silaba),
	};
};

/* ---------- a. Familias silábicas (nivel A) ---------- */

const VOCALES = ['a', 'e', 'i', 'o', 'u'];

const FAMILIAS: { consonante: string; palabras: [string, string][] }[] = [
	{ consonante: 'm', palabras: [['mamá', 'ma-má'], ['mesa', 'me-sa'], ['mula', 'mu-la']] },
	{ consonante: 'p', palabras: [['papá', 'pa-pá'], ['puma', 'pu-ma'], ['pala', 'pa-la']] },
	{ consonante: 'l', palabras: [['lima', 'li-ma'], ['lupa', 'lu-pa'], ['lana', 'la-na']] },
	{ consonante: 's', palabras: [['sapo', 'sa-po'], ['sopa', 'so-pa'], ['sala', 'sa-la']] },
	{ consonante: 'd', palabras: [['dado', 'da-do'], ['dedo', 'de-do'], ['dama', 'da-ma']] },
	{ consonante: 'n', palabras: [['nido', 'ni-do'], ['mano', 'ma-no'], ['luna', 'lu-na']] },
	{ consonante: 't', palabras: [['pato', 'pa-to'], ['moto', 'mo-to'], ['tapa', 'ta-pa']] },
];

const familia = (f: (typeof FAMILIAS)[number], i: number): Cuento => {
	const silabas: CuentoPagina[] = VOCALES.map((v, n) => {
		const s = f.consonante + v;
		const audio = audioDeFonema(s);
		return {
			numeroPagina: n + 1,
			textoCompleto: s.toUpperCase(),
			...(audio ? { audioPaginaUrl: audio } : {}),
			palabras: [{ texto: s, ...(audio ? { audioUrl: audio } : {}) }],
		};
	});
	const palabras: CuentoPagina[] = f.palabras.map(([p, partes], n) => ({
		numeroPagina: VOCALES.length + n + 1,
		textoCompleto: capitalizar(p),
		palabras: [palabraConSilabas(p, partes)],
	}));
	return {
		id: `silabas-${f.consonante}`,
		nivelId: 'nivel-a',
		titulo: `Sílabas con ${f.consonante.toUpperCase()}`,
		descripcion: `Las sílabas con ${f.consonante.toUpperCase()} y tres palabras`,
		// Portada: la primera palabra con dibujo en la app (sin ella, la app buscaría el título en ARASAAC)
		portadaUrl: dibujo(f.palabras.map(([p]) => sinTildes(p)).find((p) => PNG_ARASAAC.has(p)) ?? 'libro'),
		estado: 'publicado',
		orden: i + 1,
		fechaCreacion: ahora(),
		paginas: [...silabas, ...palabras],
	};
};

/* ---------- b. Actividades de una palabra (nivel A) ---------- */

const ACTIVIDADES: [string, string][] = [
	// u1
	['mamá', 'ma-má'], ['papá', 'pa-pá'], ['mapa', 'ma-pa'], ['mimo', 'mi-mo'],
	// u2
	['oso', 'o-so'], ['sol', 'sol'], ['ala', 'a-la'],
	// u3
	['dos', 'dos'], ['lodo', 'lo-do'], ['moda', 'mo-da'],
	// u4
	['nido', 'ni-do'], ['mano', 'ma-no'], ['luna', 'lu-na'], ['mono', 'mo-no'], ['pino', 'pi-no'],
	// u5
	['pato', 'pa-to'], ['moto', 'mo-to'], ['tapa', 'ta-pa'], ['tela', 'te-la'], ['tomate', 'to-ma-te'], ['pelota', 'pe-lo-ta'],
];

const actividad = ([palabra, partes]: [string, string]): Cuento => {
	const p = palabraConSilabas(palabra, partes);
	return {
		id: `act-${sinTildes(palabra)}`,
		nivelId: 'nivel-a',
		titulo: p.texto,
		descripcion: `Actividad individual: ${p.texto}`,
		portadaUrl: p.pictogramaUrl,
		estado: 'publicado',
		fechaCreacion: ahora(),
		paginas: [{ numeroPagina: 1, textoCompleto: p.texto, palabras: [p] }],
	};
};

/* ---------- c. Un cuento corto por unidad (nivel B) ---------- */

/** Palabra clave de una oración: archivo del dibujo y, si hace falta, clave de búsqueda en ARASAAC. */
type Clave = [archivo: string, clave?: string];

const palabraDeOracion = (texto: string, claves: Record<string, Clave>): CuentoPalabra => {
	const dato = claves[sinTildes(texto)];
	if (!dato) return { texto };
	const [archivo, claveExplicita] = dato;
	const audio = audioDePalabra(archivo);
	const clave = claveExplicita ?? (PNG_ARASAAC.has(archivo) ? undefined : archivo);
	return {
		texto,
		pictogramaUrl: dibujo(archivo),
		...(clave ? { clave } : {}),
		...(audio ? { audioUrl: audio } : {}),
	};
};

/** Una página: el texto lleva signos para mostrar; cada palabra va sin ellos. */
const oracion = (n: number, textoCompleto: string, claves: Record<string, Clave>): CuentoPagina => ({
	numeroPagina: n,
	textoCompleto,
	palabras: textoCompleto
		.replace(/[¡!¿?.,;:]/g, '')
		.split(/\s+/)
		.filter(Boolean)
		.map((t) => palabraDeOracion(t, claves)),
});

interface CuentoUnidad {
	id: string;
	titulo: string;
	descripcion: string;
	portada: string;
	claves: Record<string, Clave>;
	oraciones: string[];
}

const CUENTOS_DE_UNIDAD: CuentoUnidad[] = [
	{
		id: 'cuento-u1',
		titulo: 'Mamá y Papá',
		descripcion: 'Mamá y papá (M, P)',
		portada: 'mama',
		claves: { mama: ['mama'], papa: ['papa'], ama: ['ama'], yo: ['yo'] },
		oraciones: ['Mi mamá me mima.', 'Papá ama a mamá.', '¡Mamá, papá y yo!'],
	},
	{
		id: 'cuento-u2',
		titulo: 'El Oso',
		descripcion: 'Un oso, el sol y la sopa (L, S)',
		portada: 'oso',
		claves: { oso: ['oso'], sol: ['sol'], sopa: ['sopa'], sale: ['salir', 'salir'] },
		oraciones: ['El oso sale.', 'Sale el sol.', 'Oso, sopa y sol.'],
	},
	{
		id: 'cuento-u3',
		titulo: 'Los Dados',
		descripcion: 'Dos dados para jugar (D)',
		portada: 'dado',
		claves: { dado: ['dado'], dados: ['dado'], dos: ['dos', 'dos'] },
		oraciones: ['Los dos dados.', 'Lola usa el dado.', '¡Dame el dado!'],
	},
	{
		id: 'cuento-u4',
		titulo: 'La Luna',
		descripcion: 'La luna, un nido y un pino (N)',
		portada: 'luna',
		claves: { luna: ['luna'], nido: ['nido'], pino: ['pino'] },
		oraciones: ['La luna sale.', 'Nido en el pino.', 'Luna, nido y pino.'],
	},
	{
		id: 'cuento-u5',
		titulo: 'El Pato Tito',
		descripcion: 'Tito es un pato con una pelota (T)',
		portada: 'pato',
		claves: { pato: ['pato'], sopa: ['sopa'], pelota: ['pelota'], toma: ['tomar', 'tomar'] },
		oraciones: ['Tito es un pato.', 'Tito toma sopa.', '¡Tito tiene una pelota!'],
	},
];

const cuentoDeUnidad = (c: CuentoUnidad): Cuento => ({
	id: c.id,
	nivelId: 'nivel-b',
	titulo: c.titulo,
	descripcion: c.descripcion,
	portadaUrl: dibujo(c.portada),
	estado: 'publicado',
	fechaCreacion: ahora(),
	paginas: c.oraciones.map((o, i) => oracion(i + 1, o, c.claves)),
});

export const CUENTOS_UNIDADES: Cuento[] = [
	...FAMILIAS.map(familia),
	...ACTIVIDADES.map(actividad),
	...CUENTOS_DE_UNIDAD.map(cuentoDeUnidad),
];

/** Agrega lo que falta (por id); nunca pisa un cuento que ya existe. */
export async function sembrarCuentosUnidades() {
	for (const cuento of CUENTOS_UNIDADES) {
		if (cuento.id && !(await db.cuentos.get(cuento.id))) await db.cuentos.put(cuento);
	}
}
