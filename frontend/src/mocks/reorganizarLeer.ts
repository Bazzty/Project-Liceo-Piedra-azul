import { db } from '@/db/db';

/**
 * Reacomoda el contenido sembrado de Leer (idempotente). Nunca cambia ids ni toca cuentos con `origen`
 * (los de la docente); el avance cuelga del cuentoId y se conserva.
 */
export async function reorganizarLeer() {
	await db.transaction('rw', db.cuentos, async () => {
		// a. Cuentos que cambian de nivel
		const destinos: Record<string, string> = { 'cuento-auto-ana': 'nivel-vocales', 'cuento-escuela': 'nivel-c' };
		for (const [id, nivelId] of Object.entries(destinos)) {
			const c = await db.cuentos.get(id);
			if (c && !c.origen && c.nivelId !== nivelId) await db.cuentos.update(id, { nivelId });
		}

		// b. Cuento de prueba que ya no se siembra: se borra solo si nadie lo tocó
		const mochila = await db.cuentos.get('cuento-mochila');
		if (mochila && !mochila.origen && mochila.estado === 'en_revision' && !mochila.fechaCambio) {
			await db.cuentos.delete('cuento-mochila');
		}

		// c. Sílaba NA de "Lana": sin audio la app usa la voz del dispositivo
		const lana = await db.cuentos.get('act-lana');
		const silaba = lana?.paginas?.[0]?.palabras?.[0]?.silabas?.[1];
		if (lana && !lana.origen && silaba && silaba.texto === 'NA' && silaba.audioUrl === '/audio/fonemas/a.mp3') {
			delete silaba.audioUrl;
			await db.cuentos.put(lana);
		}
	});
}
