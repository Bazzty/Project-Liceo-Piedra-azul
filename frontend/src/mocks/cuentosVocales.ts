import { db } from '@/db/db';
import type { Cuento, CuentoPagina, CuentoPalabra } from '@/types';
import { AUDIO_PICTOGRAMAS, PNG_ARASAAC } from '@/mocks/recursosExistentes';

/* ============================================================
   Nivel B (id «nivel-vocales») · Las vocales: una colección por vocal. Primero se ve y se oye la letra
   (/public/audio/fonemas) y luego tres palabras que empiezan con ella, con su dibujo.
   Las palabras sin audio grabado se leen con la voz del dispositivo hasta que se grabe
   (ver scripts/audios.manifest.json).
   ============================================================ */

const ahora = () => new Date().toISOString();

const dibujo = (archivo: string) => `/pictogramas/arasaac/${archivo}.png`;

/** Palabra con dibujo. Si ya hay audio grabado de ese dibujo se usa; si no, queda sin audio. */
const palabra = (texto: string, archivo: string, conAudio = false): CuentoPalabra => ({
	texto,
	pictogramaUrl: dibujo(archivo),
	// Si el dibujo aún no está en /public, la app lo busca en ARASAAC con esta clave
	...(PNG_ARASAAC.has(archivo) ? {} : { clave: archivo }),
	...(conAudio ? { audioUrl: `/audio/pictogramas/${archivo}.mp3` } : {}),
});

const paginaLetra = (vocal: string, numeroPagina = 1): CuentoPagina => ({
	numeroPagina,
	textoCompleto: vocal.toUpperCase(),
	audioPaginaUrl: `/audio/fonemas/${vocal}.mp3`,
	palabras: [{ texto: `${vocal.toUpperCase()} ${vocal}`, audioUrl: `/audio/fonemas/${vocal}.mp3` }],
});

interface Vocal {
	letra: string;
	palabras: [string, string, boolean?][];
}

const VOCALES: Vocal[] = [
	{ letra: 'a', palabras: [['auto', 'auto', true], ['agua', 'agua', true], ['abeja', 'abeja']] },
	{ letra: 'e', palabras: [['elefante', 'elefante'], ['escalera', 'escalera'], ['escuchar', 'escuchar', true]] },
	{ letra: 'i', palabras: [['isla', 'isla'], ['iguana', 'iguana'], ['imán', 'iman']] },
	{ letra: 'o', palabras: [['oso', 'oso'], ['ojo', 'ojo'], ['oreja', 'oreja']] },
	{ letra: 'u', palabras: [['uva', 'uva'], ['uña', 'unia'], ['unicornio', 'unicornio']] },
];

export const CUENTOS_VOCALES: Cuento[] = VOCALES.map((v, i) => ({
	id: `vocal-${v.letra}`,
	nivelId: 'nivel-vocales',
	titulo: `La vocal ${v.letra.toUpperCase()}`,
	descripcion: `Conoce la ${v.letra.toUpperCase()} y palabras que empiezan con ella`,
	portadaUrl: dibujo(v.palabras[0][1]),
	estado: 'publicado',
	orden: i + 1,
	fechaCreacion: ahora(),
	paginas: [
		paginaLetra(v.letra),
		...v.palabras.map(([texto, archivo, audio], n): CuentoPagina => {
			const p = palabra(texto, archivo, audio);
			return { numeroPagina: n + 2, textoCompleto: texto, audioPaginaUrl: p.audioUrl, palabras: [p] };
		}),
	],
}));

/** Segunda colección por vocal: la letra y dos palabras más. Orden 6 a 10. */
const VOCALES_2: Vocal[] = [
	{ letra: 'a', palabras: [['árbol', 'arbol'], ['avión', 'avion']] },
	{ letra: 'e', palabras: [['estrella', 'estrella'], ['enano', 'enano']] },
	{ letra: 'i', palabras: [['iglú', 'iglu'], ['imán', 'iman']] },
	{ letra: 'o', palabras: [['oveja', 'oveja'], ['olla', 'olla']] },
	{ letra: 'u', palabras: [['uno', 'uno'], ['uniforme', 'uniforme']] },
];

/** Una página con una palabra; el audio solo si ya está grabado. */
const paginaPalabra = (n: number, texto: string, archivo: string): CuentoPagina => {
	const p = palabra(texto, archivo, AUDIO_PICTOGRAMAS.has(archivo));
	return { numeroPagina: n, textoCompleto: texto, audioPaginaUrl: p.audioUrl, palabras: [p] };
};

const CUENTOS_VOCALES_2: Cuento[] = VOCALES_2.map((v, i) => ({
	id: `vocal-${v.letra}-2`,
	nivelId: 'nivel-vocales',
	titulo: `Más palabras con ${v.letra.toUpperCase()}`,
	descripcion: `Dos palabras más que empiezan con ${v.letra.toUpperCase()}`,
	portadaUrl: dibujo(v.palabras[0][1]),
	estado: 'publicado',
	orden: i + 6,
	fechaCreacion: ahora(),
	paginas: [paginaLetra(v.letra), ...v.palabras.map(([texto, archivo], n) => paginaPalabra(n + 2, texto, archivo))],
}));

const PALABRAS_TODAS: [string, string][] = [['auto', 'auto'], ['elefante', 'elefante'], ['isla', 'isla'], ['oso', 'oso'], ['uva', 'uva']];

const VOCALES_TODAS: Cuento = {
	id: 'vocales-todas',
	nivelId: 'nivel-vocales',
	titulo: 'Todas las vocales',
	descripcion: 'A, E, I, O, U y una palabra de cada una',
	portadaUrl: dibujo('auto'),
	estado: 'publicado',
	orden: 11,
	fechaCreacion: ahora(),
	paginas: [
		...VOCALES.map((v, n) => paginaLetra(v.letra, n + 1)),
		...PALABRAS_TODAS.map(([texto, archivo], n) => paginaPalabra(VOCALES.length + n + 1, texto, archivo)),
	],
};

export const CUENTOS_VOCALES_NUEVOS: Cuento[] = [...CUENTOS_VOCALES_2, VOCALES_TODAS];

export async function sembrarCuentosVocales() {
	// Los cuentos nuevos solo se agregan si faltan
	for (const cuento of CUENTOS_VOCALES_NUEVOS) {
		if (cuento.id && !(await db.cuentos.get(cuento.id))) await db.cuentos.put(cuento);
	}
	for (const cuento of CUENTOS_VOCALES) {
		if (!cuento.id) continue;
		const existente = await db.cuentos.get(cuento.id);
		if (!existente) await db.cuentos.put(cuento);
		// Navegadores que ya los tenían dentro del nivel de sílabas: pasan a su propio nivel
		else if (existente.nivelId !== cuento.nivelId) await db.cuentos.update(cuento.id, { nivelId: cuento.nivelId });
	}
}
