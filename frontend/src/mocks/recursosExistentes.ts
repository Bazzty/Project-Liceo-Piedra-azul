/* ============================================================
   Archivos que YA existen en /public. Se mantienen a mano (sin fs en runtime) para que el contenido
   sembrado solo apunte a audios y dibujos reales; lo que falta usa la voz del dispositivo o ARASAAC.
   cuentosUnidades.test.ts comprueba que cada entrada exista de verdad.
   ============================================================ */

/** /public/audio/fonemas/<x>.mp3 */
export const AUDIO_FONEMAS = new Set(
	'a e i o u ma me mi mo mu pa pe pi po pu la le li lo lu sa se si so su da de di do du'.split(' '),
);

/** /public/audio/pictogramas/<x>.mp3 */
export const AUDIO_PICTOGRAMAS = new Set(
	`abrazar agua ama amigo asustado auto ayuda azul bano bien calor cansado colegio comer dolor dormir enojado escuchar
feliz frio gracias ir jugar lapiz libro mama mas mesa mochila nina nino no papa parar profesor profesora quiero si silla
terminado triste ver yo`.split(/\s+/),
);

/** /public/audio/palabras/<x>.mp3, por palabra */
export const AUDIO_PALABRAS: Record<string, string> = {
	dado: 'da_dado',
	dama: 'da_dama',
	dedo: 'de_dedo',
	lana: 'la_lana',
	lila: 'li_lila',
	lima: 'li_lima',
	lupa: 'lu_lupa',
	masa: 'ma_masa',
	mesa: 'me_mesa',
	mimi: 'mi_mimi',
	mula: 'mu_mula',
	pala: 'pa_pala',
	pelo: 'pe_pelo',
	piso: 'pi_piso',
	puma: 'pu_puma',
	sala: 'sa_sala',
	sapo: 'sa_sapo',
	sopa: 'so_sopa',
};

/** /public/pictogramas/arasaac/<x>.png */
export const PNG_ARASAAC = new Set(
	`abeja abrazar agua ama amigo asustado auto ayuda azul bano bien calor cama cansado colegio comer dado dama dedo dolor
dormir elefante enojado escalera escuchar feliz frio gato gracias iguana iman ir isla jugar lana lapiz libro lila lima
lupa mama mas masa mesa mimi mochila mula nina nino no ojo oreja oso pala pan papa parar pelo piso profesor puma quiero
sala saltar sapo si silla sopa terminado tomar triste unia unicornio uva ver yo`.split(/\s+/),
);

/** Minúsculas y sin tildes ni eñe: nombre de archivo de una palabra. */
export const sinTildes = (s: string) =>
	s
		.toLowerCase()
		.replace(/ñ/g, 'ni')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '');

/** Audio de la palabra si hay archivo grabado (por nombre de dibujo o por palabra). */
export const audioDePalabra = (archivo: string): string | undefined =>
	AUDIO_PICTOGRAMAS.has(archivo)
		? `/audio/pictogramas/${archivo}.mp3`
		: AUDIO_PALABRAS[archivo]
			? `/audio/palabras/${AUDIO_PALABRAS[archivo]}.mp3`
			: undefined;

/** Audio de una sílaba o vocal si el fonema existe. */
export const audioDeFonema = (silaba: string): string | undefined => {
	const s = sinTildes(silaba);
	return AUDIO_FONEMAS.has(s) ? `/audio/fonemas/${s}.mp3` : undefined;
};
