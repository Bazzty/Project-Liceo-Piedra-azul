import { db } from '@/db/db';
import type { Cuento, CuentoPagina, CuentoPalabra } from '@/types';
import { AUDIO_PICTOGRAMAS, PNG_ARASAAC } from '@/mocks/recursosExistentes';

/* ============================================================
   Nivel C · Palabras: colecciones por tema con pictogramas y audios que ya existen
   (/public/pictogramas/arasaac y /public/audio/pictogramas). Cada página muestra una palabra
   grande; la última junta dos o tres en una frase corta, que también sirve para la actividad
   de ordenar.
   ============================================================ */

const ahora = () => new Date().toISOString();

/** Palabra con su pictograma y su audio. `archivo` es el nombre del archivo (sin tilde ni eñe). */
const palabra = (texto: string, archivo: string): CuentoPalabra => ({
	texto,
	pictogramaUrl: `/pictogramas/arasaac/${archivo}.png`,
	// Sin png, la app lo busca en ARASAAC con `clave`; sin mp3, lee la voz del dispositivo
	...(PNG_ARASAAC.has(archivo) ? {} : { clave: archivo }),
	...(AUDIO_PICTOGRAMAS.has(archivo) ? { audioUrl: `/audio/pictogramas/${archivo}.mp3` } : {}),
});

/** Palabra de la frase: sin archivo (p. ej. «y») va sola, sin dibujo. */
const palabraDeFrase = ([texto, archivo]: [string, string?]): CuentoPalabra => (archivo ? palabra(texto, archivo) : { texto });

const soloUna = (n: number, p: CuentoPalabra): CuentoPagina => ({
	numeroPagina: n,
	textoCompleto: p.texto,
	audioPaginaUrl: p.audioUrl,
	palabras: [p],
});

const frase = (n: number, texto: string, palabras: CuentoPalabra[]): CuentoPagina => ({
	numeroPagina: n,
	textoCompleto: texto,
	palabras,
});

interface Coleccion {
	id: string;
	titulo: string;
	descripcion: string;
	portada: string;
	palabras: [string, string][];
	frase: { texto: string; palabras: [string, string?][] };
}

const COLECCIONES: Coleccion[] = [
	{
		id: 'palabras-familia',
		titulo: 'Mi Familia y Mis Amigos',
		descripcion: 'Las personas que quiero',
		portada: 'mama',
		palabras: [['mamá', 'mama'], ['papá', 'papa'], ['niño', 'nino'], ['niña', 'nina'], ['amigo', 'amigo'], ['profesor', 'profesor']],
		frase: { texto: 'Mamá ama papá.', palabras: [['mamá', 'mama'], ['ama', 'ama'], ['papá', 'papa']] },
	},
	{
		id: 'palabras-cosas',
		titulo: 'Mis Cosas',
		descripcion: 'Objetos del colegio y de la casa',
		portada: 'mochila',
		palabras: [['auto', 'auto'], ['libro', 'libro'], ['lápiz', 'lapiz'], ['mesa', 'mesa'], ['silla', 'silla'], ['mochila', 'mochila']],
		frase: { texto: 'Mochila azul.', palabras: [['mochila', 'mochila'], ['azul', 'azul']] },
	},
	{
		id: 'palabras-acciones',
		titulo: 'Lo Que Hago',
		descripcion: 'Acciones de todos los días',
		portada: 'jugar',
		palabras: [['comer', 'comer'], ['dormir', 'dormir'], ['jugar', 'jugar'], ['ir', 'ir'], ['ver', 'ver'], ['escuchar', 'escuchar']],
		frase: { texto: 'Yo quiero jugar.', palabras: [['yo', 'yo'], ['quiero', 'quiero'], ['jugar', 'jugar']] },
	},
	{
		id: 'palabras-emociones',
		titulo: 'Cómo Me Siento',
		descripcion: 'Emociones y cómo pedir ayuda',
		portada: 'feliz',
		palabras: [['feliz', 'feliz'], ['triste', 'triste'], ['enojado', 'enojado'], ['asustado', 'asustado'], ['cansado', 'cansado'], ['bien', 'bien']],
		frase: { texto: 'Yo quiero ayuda.', palabras: [['yo', 'yo'], ['quiero', 'quiero'], ['ayuda', 'ayuda']] },
	},
	{
		id: 'palabras-comida',
		titulo: 'La Comida',
		descripcion: 'Lo que comemos y tomamos',
		portada: 'pan',
		palabras: [['pan', 'pan'], ['agua', 'agua'], ['leche', 'leche'], ['manzana', 'manzana'], ['galleta', 'galleta'], ['plátano', 'platano']],
		frase: { texto: 'Yo quiero pan.', palabras: [['yo', 'yo'], ['quiero', 'quiero'], ['pan', 'pan']] },
	},
	{
		id: 'palabras-cuerpo',
		titulo: 'Mi Cuerpo',
		descripcion: 'Las partes de mi cuerpo',
		portada: 'ojo',
		palabras: [['ojo', 'ojo'], ['oreja', 'oreja'], ['mano', 'mano'], ['boca', 'boca'], ['pie', 'pie'], ['nariz', 'nariz']],
		frase: { texto: 'Mano y pie.', palabras: [['mano', 'mano'], ['y'], ['pie', 'pie']] },
	},
	{
		id: 'palabras-animales',
		titulo: 'Los Animales',
		descripcion: 'Animales que conocemos',
		portada: 'gato',
		palabras: [['gato', 'gato'], ['perro', 'perro'], ['pájaro', 'pajaro'], ['pez', 'pez'], ['vaca', 'vaca'], ['caballo', 'caballo']],
		frase: { texto: 'Gato y perro.', palabras: [['gato', 'gato'], ['y'], ['perro', 'perro']] },
	},
];

export const CUENTOS_PALABRAS: Cuento[] = COLECCIONES.map((c) => ({
	id: c.id,
	nivelId: 'nivel-c',
	titulo: c.titulo,
	descripcion: c.descripcion,
	portadaUrl: `/pictogramas/arasaac/${c.portada}.png`,
	estado: 'publicado',
	fechaCreacion: ahora(),
	paginas: [
		...c.palabras.map(([texto, archivo], i) => soloUna(i + 1, palabra(texto, archivo))),
		frase(c.palabras.length + 1, c.frase.texto, c.frase.palabras.map(palabraDeFrase)),
	],
}));

export async function sembrarCuentosPalabras() {
	if (!(await db.niveles.get('nivel-c'))) {
		await db.niveles.put({
			id: 'nivel-c',
			codigo: 'C',
			nombre: 'Palabras',
			descripcion: 'Palabras de todos los días con su imagen y su voz',
			orden: 3,
		});
	}
	for (const cuento of CUENTOS_PALABRAS) {
		if (cuento.id && !(await db.cuentos.get(cuento.id))) await db.cuentos.put(cuento);
	}
}
