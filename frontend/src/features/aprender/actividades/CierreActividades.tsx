import React from 'react';
import { BookOpen, Home, RotateCcw, Star } from 'lucide-react';
import { Sticker } from '@/features/estrellas/Sticker';
import { LayoutEstudiante } from '@/shared/components/LayoutEstudiante';
import { LluviaEstrellas } from '@/shared/components/LluviaEstrellas';
import { OsoBurbuja } from '@/shared/components/OsoBurbuja';
import { getPersonajeAudio } from '@/shared/config/audioConfig';
import { Button } from '@/shared/ui';

export interface CierreActividadesProps {
	/** Rondas resueltas sin ayuda. */
	aciertos: number;
	total: number;
	stickerNuevo: number | null;
	alReiniciar: () => void;
	alVolver: () => void;
	alInicio: () => void;
}

const Botones: React.FC<Pick<CierreActividadesProps, 'alReiniciar' | 'alVolver' | 'alInicio'>> = ({ alReiniciar, alVolver, alInicio }) => (
	<div className="flex flex-wrap items-center justify-center gap-4">
		<Button variant="accent" size="xl" onClick={alReiniciar}>
			<RotateCcw className="w-8 h-8" aria-hidden />
			Jugar otra vez
		</Button>
		<Button variant="secondary" size="xl" onClick={alVolver}>
			<BookOpen className="w-8 h-8" aria-hidden />
			Otro cuento
		</Button>
		<Button variant="secondary" size="xl" onClick={alInicio}>
			<Home className="w-8 h-8" aria-hidden />
			Inicio
		</Button>
	</div>
);

/**
 * Pantalla final de las actividades. Solo se celebra (baile, estrellas, sticker) si resolvió al menos una ronda sin
 * ayuda; si todo lo resolvió el «Te ayudo», el cierre es tranquilo y sin premio.
 */
export const CierreActividades: React.FC<CierreActividadesProps> = ({ aciertos, total, stickerNuevo, alReiniciar, alVolver, alInicio }) => {
	if (aciertos <= 0) {
		return (
			<LayoutEstudiante
				osito={{ tipo: 'actor', mensaje: '¡Terminamos! Lo practicamos otra vez', reaccionInicial: 'saludo', tiempoVisible: 9000, posicion: 'max-lg:hidden bottom-8 right-8' }}
			>
				<main className="relative flex-1 w-full max-w-3xl mx-auto px-4 py-6 flex flex-col items-center justify-center gap-6 text-center">
					<h1 className="text-4xl sm:text-5xl font-black text-primary bg-surface/90 rounded-full px-8 py-2">¡Terminamos!</h1>
					<OsoBurbuja mensaje="¡Terminamos! Lo practicamos otra vez" size="md" hablarAlAparecer className="lg:hidden" />
					<Botones alReiniciar={alReiniciar} alVolver={alVolver} alInicio={alInicio} />
				</main>
			</LayoutEstudiante>
		);
	}
	const estrellas = aciertos / total >= 0.8 ? 3 : aciertos / total >= 0.5 ? 2 : 1;
	return (
		<LayoutEstudiante
			osito={{ tipo: 'actor', mensaje: '¡Lo lograste!', audioUrl: getPersonajeAudio('felicitaciones'), reaccionInicial: 'baile', tiempoVisible: 9000, posicion: 'max-lg:hidden bottom-8 right-8' }}
		>
			<LluviaEstrellas />
			<main className="relative flex-1 w-full max-w-3xl mx-auto px-4 py-6 flex flex-col items-center justify-center gap-6 text-center">
				<h1 className="text-4xl sm:text-5xl font-black text-primary bg-surface/90 rounded-full px-8 py-2">¡Qué bien jugaste!</h1>
				<div className="flex items-center justify-center gap-3 bg-surface/90 rounded-full px-8 py-4" role="img" aria-label={`${estrellas} de 3 estrellas`}>
					{[1, 2, 3].map((n) => (
						<Star key={n} className={`w-16 h-16 sm:w-24 sm:h-24 ${n <= estrellas ? 'fill-accent text-borderStrong animate-pop' : 'text-borderStrong opacity-40'}`} strokeWidth={2.5} aria-hidden />
					))}
				</div>
				{stickerNuevo !== null && (
					<div className="flex flex-col items-center gap-2">
						<Sticker indice={stickerNuevo} obtenido size="lg" animar />
						<p className="text-2xl font-black text-primary bg-surface/90 rounded-full px-5 py-1">¡Sticker nuevo!</p>
					</div>
				)}
				<OsoBurbuja mensaje="¡Lo lograste!" audioUrl={getPersonajeAudio('felicitaciones')} size="md" className="lg:hidden" />
				<Botones alReiniciar={alReiniciar} alVolver={alVolver} alInicio={alInicio} />
			</main>
		</LayoutEstudiante>
	);
};
