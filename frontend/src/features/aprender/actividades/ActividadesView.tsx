import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, Leaf, Lightbulb, Play, Star, Volume2 } from 'lucide-react';
import { crearRegistro, useCuento, useCuentos, useRegistrosDeAlumno } from '@/api';
import { ROUTES } from '@/app/routes';
import { lugarDeLaSesion, useAuthStore } from '@/shared/store/useAuthStore';
import { palabrasDificiles, resultadosDeRegistros } from '@/features/docente/components/resultados';
import { useColeccion } from '@/features/estrellas/useColeccion';
import { PictogramaCard } from '@/features/aprender/components/PictogramaCard';
import { sonarAcierto, sonarToque } from '@/shared/audio/sonidos';
import { LayoutEstudiante } from '@/shared/components/LayoutEstudiante';
import { OsoBurbuja } from '@/shared/components/OsoBurbuja';
import type { ClaveAudio } from '@/shared/config/audiosInterfaz';
import { useHablar } from '@/shared/hooks/useHablar';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useCalmaStore } from '@/shared/store/useCalmaStore';
import { usePlayerStore } from '@/shared/store/usePlayerStore';
import { useGuideStore } from '@/shared/store/useGuideStore';
import { useEnPausa } from '@/shared/pausas';
import { Button } from '@/shared/ui';
import type { CuentoPalabra, Silaba } from '@/types';
import { CierreActividades } from './CierreActividades';
import { generarRondas, reducirRonda, type CartaMemoria, type Ronda } from './generarRondas';

const FALLOS_PARA_AYUDA = 2;
const PAUSA_TRAS_ACIERTO = 1300;

/** Dice la palabra con su grabación; si no la tiene, con la voz del navegador. */
const useDecirPalabra = () => {
	const hablar = useHablar();
	return useCallback(
		(p: CuentoPalabra) => {
			if (p.audioUrl) usePlayerStore.getState().playAudio(p.audioUrl, { alFallar: () => hablar(p.texto) });
			else hablar(p.texto);
		},
		[hablar]
	);
};

/** `setTimeout` que se cancela solo al desmontar: una ronda que se cierra no sigue disparando avisos ni registros. */
const useTemporizadores = () => {
	const ids = useRef<ReturnType<typeof setTimeout>[]>([]);
	useEffect(() => {
		const guardados = ids.current;
		return () => guardados.forEach(clearTimeout);
	}, []);
	return useCallback((accion: () => void, ms: number) => {
		ids.current.push(setTimeout(accion, ms));
	}, []);
};

/** Misma palabra del cuento (por texto: dos referencias distintas pueden ser la misma palabra). */
const mismaPalabra = (a: CuentoPalabra | undefined, b: CuentoPalabra | undefined) => !!a && !!b && a.texto === b.texto;

/** Imagen de la palabra; las que no tienen pictograma (me, de, el…) se muestran escritas. */
const FichaPalabra: React.FC<{ p: CuentoPalabra; className?: string }> = ({ p, className = '' }) =>
	p.pictogramaUrl ? (
		<img src={p.pictogramaUrl} alt={p.texto} className={`w-full h-full object-contain ${className}`} />
	) : (
		<span className="text-2xl sm:text-4xl font-black text-primary">{p.texto}</span>
	);

/**
 * La pregunta del juego, dicha en voz alta (los niños todavía no leen): suena sola al empezar y el
 * parlante la repite cuando quieran. Sin texto en pantalla.
 */
const PreguntaVoz: React.FC<{ texto: string; clave?: ClaveAudio; retraso?: number }> = ({ texto, clave, retraso = 700 }) => {
	const hablar = useHablar();
	useEffect(() => {
		const id = setTimeout(() => hablar(texto, clave), retraso);
		return () => clearTimeout(id);
	}, [hablar, texto, clave, retraso]);
	return (
		<button
			type="button"
			onClick={() => hablar(texto, clave)}
			aria-label={`Escuchar la pregunta: ${texto}`}
			className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-accent text-onAccent border-4 border-borderStrong flex items-center justify-center cursor-pointer hover:bg-accent-hover active:scale-95 transition-all shadow-card"
		>
			<Volume2 className="w-8 h-8 sm:w-10 sm:h-10" aria-hidden />
		</button>
	);
};

interface RondaProps {
	ronda: Ronda;
	/** `conAyuda` es true si el niño necesitó que le mostráramos la respuesta; `tema` es la palabra o frase trabajada. */
	alTerminar: (conAyuda: boolean, tema?: string) => void;
}

/** Marco de una opción: se mueve si no era, se ilumina si es la ayuda y se pone verde si acertó. */
const claseOpcion = (estado: 'normal' | 'error' | 'ayuda' | 'acierto') =>
	`relative flex flex-col items-center justify-center gap-2 rounded-card border-4 bg-surface p-3 sm:p-4 shadow-card cursor-pointer transition-all active:scale-95 ${
		estado === 'acierto'
			? 'border-statusOk bg-statusOk/15 scale-105'
			: estado === 'ayuda'
				? 'border-brand ring-8 ring-accent/80 animate-pulso'
				: estado === 'error'
					? 'border-borderStrong opacity-60 animate-saltito'
					: 'border-borderStrong hover:border-brand'
	}`;

/** Una ronda de elegir entre tres: escuchar la palabra y tocar la imagen, o ver la imagen y tocar la palabra. */
const RondaElegir: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'escucha' | 'lee' }> }> = ({ ronda, alTerminar }) => {
	const decir = useDecirPalabra();
	const esperar = useTemporizadores();
	const [fallos, setFallos] = useState<string[]>([]);
	const [acertada, setAcertada] = useState(false);
	const esEscucha = ronda.tipo === 'escucha';
	const ayuda = fallos.length >= FALLOS_PARA_AYUDA;

	// En los dos juegos se dice la palabra al empezar: quien no lee la escucha y la busca
	useEffect(() => {
		const id = setTimeout(() => decir(ronda.meta), 500);
		return () => clearTimeout(id);
	}, [decir, ronda.meta]);

	const elegir = (p: CuentoPalabra) => {
		if (acertada) return;
		// Al tocar una palabra escrita se oye, para que pueda comparar con lo que escuchó
		if (!esEscucha) decir(p);
		if (p.texto === ronda.meta.texto) {
			setAcertada(true);
			sonarAcierto();
			useGuideStore.getState().reaccionar('feliz');
			esperar(() => alTerminar(ayuda, ronda.meta.texto), PAUSA_TRAS_ACIERTO);
		} else {
			sonarToque();
			useGuideStore.getState().reaccionar('animo');
			setFallos((f) => [...f, p.texto]);
			if (esEscucha) decir(p);
		}
	};

	const estadoDe = (p: CuentoPalabra) =>
		acertada && p.texto === ronda.meta.texto
			? 'acierto'
			: ayuda && !acertada && p.texto === ronda.meta.texto
				? 'ayuda'
				: fallos.includes(p.texto)
					? 'error'
					: 'normal';

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-8">
			{!esEscucha && <PreguntaVoz texto="¿Cuál es?" clave="cual_es" retraso={1800} />}
			{esEscucha ? (
				<button
					type="button"
					onClick={() => decir(ronda.meta)}
					aria-label="Escuchar otra vez"
					className="min-h-20 sm:min-h-24 px-8 sm:px-12 rounded-full bg-accent text-onAccent border-4 border-borderStrong flex items-center gap-4 text-3xl sm:text-4xl font-black cursor-pointer hover:bg-accent-hover active:scale-95 transition-all shadow-card"
				>
					<Volume2 className="w-10 h-10 sm:w-12 sm:h-12" aria-hidden />
					<Volume2 className="w-7 h-7 sm:w-9 sm:h-9 opacity-60" aria-hidden />
				</button>
			) : (
				// Solo la imagen (si se viera la palabra, bastaría con copiarla); tocarla dice la palabra
				<button
					type="button"
					onClick={() => decir(ronda.meta)}
					aria-label="Escuchar la palabra"
					className="relative w-44 h-44 sm:w-60 sm:h-60 rounded-card border-4 border-borderStrong bg-surface p-3 shadow-card cursor-pointer active:scale-95 transition-transform"
				>
					<img src={ronda.meta.pictogramaUrl} alt="" className="w-full h-full object-contain" />
					<Volume2 className="absolute bottom-2 right-2 w-9 h-9 p-1.5 rounded-full bg-accent text-onAccent border-2 border-borderStrong" aria-hidden />
				</button>
			)}

			<div className="flex flex-wrap items-stretch justify-center gap-4 sm:gap-6 w-full">
				{ronda.opciones.map((p) => (
					<button key={p.texto} type="button" onClick={() => elegir(p)} className={`${claseOpcion(estadoDe(p))} ${esEscucha ? 'w-36 h-36 sm:w-52 sm:h-52' : 'min-w-36 sm:min-w-52 min-h-24 sm:min-h-32'}`} aria-label={esEscucha ? p.texto : undefined}>
						{esEscucha ? (
							<img src={p.pictogramaUrl} alt="" className="w-full h-full object-contain" />
						) : (
							<span className="text-3xl sm:text-5xl font-black text-primary">{p.texto}</span>
						)}
					</button>
				))}
			</div>
		</div>
	);
};

/** ¿Con qué sonido empieza? Se oye la palabra, se ve su imagen y se elige la sílaba inicial. */
const RondaSonido: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'sonido' }> }> = ({ ronda, alTerminar }) => {
	const decir = useDecirPalabra();
	const hablar = useHablar();
	const esperar = useTemporizadores();
	const [fallos, setFallos] = useState<string[]>([]);
	const [acertada, setAcertada] = useState(false);
	const ayuda = fallos.length >= FALLOS_PARA_AYUDA;

	useEffect(() => {
		const id = setTimeout(() => decir(ronda.meta), 500);
		return () => clearTimeout(id);
	}, [decir, ronda.meta]);

	const elegir = (silaba: string) => {
		if (acertada) return;
		hablar(silaba);
		if (silaba === ronda.correcta) {
			setAcertada(true);
			sonarAcierto();
			useGuideStore.getState().reaccionar('feliz');
			esperar(() => alTerminar(ayuda, ronda.meta.texto), PAUSA_TRAS_ACIERTO);
		} else {
			sonarToque();
			useGuideStore.getState().reaccionar('animo');
			setFallos((f) => [...f, silaba]);
		}
	};

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-8">
			<PictogramaCard palabra={{ ...ronda.meta, silabas: undefined }} grande />
			<PreguntaVoz texto="¿Con qué empieza?" clave="que_empieza" retraso={1900} />
			<div className="flex flex-wrap items-stretch justify-center gap-4 sm:gap-6 w-full">
				{ronda.opciones.map((silaba) => {
					const estado = acertada && silaba === ronda.correcta ? 'acierto' : ayuda && !acertada && silaba === ronda.correcta ? 'ayuda' : fallos.includes(silaba) ? 'error' : 'normal';
					return (
						<button key={silaba} type="button" onClick={() => elegir(silaba)} className={`${claseOpcion(estado)} min-w-32 sm:min-w-44 min-h-24 sm:min-h-32`}>
							<span className="text-5xl sm:text-7xl font-black text-primary">{silaba}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
};

const FALLOS_MEMORIA_SIN_AYUDA = 3;

/** Memoria: se dan vuelta dos cartas y se buscan las parejas de imagen y palabra. */
const RondaMemoria: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'memoria' }> }> = ({ ronda, alTerminar }) => {
	const decir = useDecirPalabra();
	const esperar = useTemporizadores();
	const [abiertas, setAbiertas] = useState<number[]>([]);
	const [parejas, setParejas] = useState<string[]>([]);
	const [fallos, setFallos] = useState(0);
	const bloqueo = useRef(false);
	const totalPares = ronda.cartas.length / 2;

	const voltear = (i: number) => {
		const carta: CartaMemoria = ronda.cartas[i];
		if (bloqueo.current || abiertas.includes(i) || parejas.includes(carta.clave)) return;
		sonarToque();
		decir(carta.palabra);
		const nuevas = [...abiertas, i];
		setAbiertas(nuevas);
		if (nuevas.length < 2) return;

		bloqueo.current = true;
		const [a, b] = nuevas.map((n) => ronda.cartas[n]);
		if (a.clave === b.clave) {
			esperar(() => {
				const logradas = [...parejas, a.clave];
				setParejas(logradas);
				setAbiertas([]);
				bloqueo.current = false;
				sonarAcierto();
				useGuideStore.getState().reaccionar('feliz');
				if (logradas.length === totalPares) esperar(() => alTerminar(fallos >= FALLOS_MEMORIA_SIN_AYUDA), PAUSA_TRAS_ACIERTO);
			}, 600);
		} else {
			esperar(() => {
				setAbiertas([]);
				setFallos((f) => f + 1);
				bloqueo.current = false;
				useGuideStore.getState().reaccionar('animo');
			}, 1100);
		}
	};

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6">
			<PreguntaVoz texto="Busca las parejas." clave="busca_parejas" />
			<div className={`grid ${ronda.cartas.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'} gap-3 sm:gap-5`}>
				{ronda.cartas.map((carta, i) => {
					const visible = abiertas.includes(i) || parejas.includes(carta.clave);
					const lograda = parejas.includes(carta.clave);
					return (
						<button
							key={`${carta.clave}-${carta.cara}`}
							type="button"
							onClick={() => voltear(i)}
							aria-label={visible ? carta.palabra.texto : 'Carta dada vuelta'}
							className={`w-28 h-28 sm:w-40 sm:h-40 rounded-card border-4 flex items-center justify-center p-2 shadow-card cursor-pointer active:scale-95 transition-all ${
								lograda ? 'border-statusOk bg-statusOk/15' : visible ? 'border-brand bg-surface' : 'border-borderStrong bg-brand hover:bg-brand-hover'
							}`}
						>
							{visible ? (
								carta.cara === 'imagen' ? (
									<img src={carta.palabra.pictogramaUrl} alt="" className="w-full h-full object-contain" />
								) : (
									<span className="text-2xl sm:text-4xl font-black text-primary">{carta.palabra.texto}</span>
								)
							) : (
								<Star className="w-12 h-12 sm:w-16 sm:h-16 text-onBrand fill-accent" strokeWidth={2.5} aria-hidden />
							)}
						</button>
					);
				})}
			</div>
		</div>
	);
};

/** Completa la frase: falta una palabra y se elige su imagen entre tres. */
const RondaCompleta: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'completa' }> }> = ({ ronda, alTerminar }) => {
	const hablar = useHablar();
	const decir = useDecirPalabra();
	const esperar = useTemporizadores();
	const [fallos, setFallos] = useState<string[]>([]);
	const [acertada, setAcertada] = useState(false);
	const meta = ronda.palabras[ronda.hueco];
	const ayuda = fallos.length >= FALLOS_PARA_AYUDA;

	const elegir = (p: CuentoPalabra) => {
		if (acertada) return;
		decir(p);
		if (p.texto === meta.texto) {
			setAcertada(true);
			sonarAcierto();
			useGuideStore.getState().reaccionar('feliz');
			esperar(() => hablar(ronda.frase), 500);
			esperar(() => alTerminar(ayuda, meta.texto), PAUSA_TRAS_ACIERTO + 1200);
		} else {
			sonarToque();
			useGuideStore.getState().reaccionar('animo');
			setFallos((f) => [...f, p.texto]);
		}
	};

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-10">
			<PreguntaVoz texto={`${ronda.palabras.slice(0, ronda.hueco).map((p) => p.texto).join(' ')}... ¿qué falta?`} />
			<div className="flex items-center justify-center gap-3 sm:gap-4 bg-surface/90 rounded-card p-3 sm:p-4" aria-label={ronda.frase}>
				{ronda.palabras.map((p, i) =>
					i === ronda.hueco && !acertada ? (
						<div key={i} className="w-24 h-24 sm:w-36 sm:h-36 rounded-control border-4 border-dashed border-borderStrong bg-app flex items-center justify-center text-4xl sm:text-6xl font-black text-secondary" aria-label="Falta una palabra">
							?
						</div>
					) : (
						<div key={i} className={`w-24 h-24 sm:w-36 sm:h-36 rounded-control border-4 flex items-center justify-center bg-surface ${i === ronda.hueco ? 'border-statusOk bg-statusOk/15 animate-pop' : 'border-borderStrong'}`}>
							<FichaPalabra p={p} className="p-1" />
						</div>
					)
				)}
			</div>
			<p className="text-2xl sm:text-4xl font-black text-primary bg-surface/90 rounded-full px-6 py-2 text-center">
				{ronda.palabras.map((p, i) => (i === ronda.hueco && !acertada ? '___' : p.texto)).join(' ')}
			</p>
			<div className="flex flex-wrap items-stretch justify-center gap-4 sm:gap-6">
				{ronda.opciones.map((p) => {
					const estado = acertada && p.texto === meta.texto ? 'acierto' : ayuda && !acertada && p.texto === meta.texto ? 'ayuda' : fallos.includes(p.texto) ? 'error' : 'normal';
					return (
						<button key={p.texto} type="button" onClick={() => elegir(p)} aria-label={p.texto} className={`${claseOpcion(estado)} w-28 h-28 sm:w-40 sm:h-40`}>
							<FichaPalabra p={p} />
						</button>
					);
				})}
			</div>
		</div>
	);
};

/** Ordenar la oración: se tocan las imágenes en el orden en que se dicen. */
const RondaOrdenar: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'ordena' }> }> = ({ ronda, alTerminar }) => {
	const decir = useDecirPalabra();
	const esperar = useTemporizadores();
	const [colocadas, setColocadas] = useState<CuentoPalabra[]>([]);
	const [fallos, setFallos] = useState(0);
	const [hubeAyuda, setHubeAyuda] = useState(false);
	const [errorActual, setErrorActual] = useState<string | null>(null);
	const siguiente = ronda.orden[colocadas.length];
	const terminada = colocadas.length === ronda.orden.length;
	const ayuda = fallos >= FALLOS_PARA_AYUDA && !terminada;
	const completaRef = useRef(false);

	const colocar = (p: CuentoPalabra, porAyuda = false) => {
		if (terminada) return;
		decir(p);
		if (mismaPalabra(p, siguiente)) {
			sonarToque();
			setErrorActual(null);
			setFallos(0);
			if (porAyuda) setHubeAyuda(true);
			const nuevas = [...colocadas, p];
			setColocadas(nuevas);
			if (nuevas.length === ronda.orden.length && !completaRef.current) {
				completaRef.current = true;
				sonarAcierto();
				useGuideStore.getState().reaccionar('baile');
				esperar(() => alTerminar(porAyuda || hubeAyuda, ronda.frase), PAUSA_TRAS_ACIERTO + 600);
			}
		} else {
			sonarToque();
			useGuideStore.getState().reaccionar('animo');
			setErrorActual(p.texto);
			setFallos((f) => f + 1);
		}
	};

	// Se quita de la mezcla una ficha por cada palabra ya colocada (comparadas por texto, respetando repetidas)
	const pendientesDeQuitar = colocadas.map((c) => c.texto);
	const disponibles = ronda.mezcla.filter((p) => {
		const k = pendientesDeQuitar.indexOf(p.texto);
		if (k === -1) return true;
		pendientesDeQuitar.splice(k, 1);
		return false;
	});

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-10">
			<PreguntaVoz texto="Pon en orden." clave="pon_en_orden" />
			<div className="flex items-center justify-center gap-3 sm:gap-4 bg-surface/90 rounded-card p-3 sm:p-4 border-4 border-dashed border-borderStrong" aria-label="Tu oración">
				{ronda.orden.map((_, i) => {
					const p = colocadas[i];
					return (
						<div key={i} className={`w-24 h-24 sm:w-36 sm:h-36 rounded-control border-4 flex items-center justify-center ${p ? 'border-statusOk bg-statusOk/15 animate-pop' : 'border-borderStrong bg-app'}`}>
							{p ? <FichaPalabra p={p} className="p-1" /> : <span className="text-3xl font-black text-secondary" aria-hidden>{i + 1}</span>}
						</div>
					);
				})}
			</div>

			{terminada ? (
				<p className="text-3xl sm:text-5xl font-black text-primary bg-surface/90 rounded-full px-8 py-2 text-center">{ronda.frase}</p>
			) : (
				<div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
					{disponibles.map((p, i) => (
						<button key={`${p.texto}-${i}`} type="button" onClick={() => colocar(p)} aria-label={p.texto} className={`${claseOpcion(ayuda && mismaPalabra(p, siguiente) ? 'ayuda' : errorActual === p.texto ? 'error' : 'normal')} w-28 h-28 sm:w-40 sm:h-40`}>
							<FichaPalabra p={p} />
						</button>
					))}
				</div>
			)}
			{ayuda && (
				<Button variant="accent" size="xl" onClick={() => siguiente && colocar(siguiente, true)} aria-label="Te ayudo">
					<Lightbulb className="w-9 h-9" aria-hidden />
					<Volume2 className="w-7 h-7 opacity-60" aria-hidden />
				</Button>
			)}
		</div>
	);
};

/** Arma la palabra: se oye y se ve la palabra y se tocan sus sílabas, mezcladas, en el orden en que suenan. */
export const RondaArmar: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'arma' }> }> = ({ ronda, alTerminar }) => {
	const hablar = useHablar();
	const decir = useDecirPalabra();
	const [colocadas, setColocadas] = useState<Silaba[]>([]);
	const [fallos, setFallos] = useState(0);
	const [huboError, setHuboError] = useState(false);
	const completaRef = useRef(false);
	const siguiente = ronda.silabas[colocadas.length];
	const terminada = colocadas.length === ronda.silabas.length;
	const ayuda = fallos >= FALLOS_PARA_AYUDA && !terminada;
	const disponibles = ronda.mezcla.filter((s) => !colocadas.includes(s));
	// Con sílabas repetidas («ma-ma») se resalta solo la primera que sirve
	const sugerida = ayuda ? disponibles.find((s) => s.texto === siguiente.texto) : undefined;

	useEffect(() => {
		const id = setTimeout(() => decir(ronda.meta), 500);
		return () => clearTimeout(id);
	}, [decir, ronda.meta]);

	const decirSilaba = (s: Silaba) => {
		if (s.audioUrl) usePlayerStore.getState().playAudio(s.audioUrl, { alFallar: () => hablar(s.texto) });
		else hablar(s.texto);
	};

	const tocar = (s: Silaba) => {
		if (terminada) return;
		decirSilaba(s);
		if (s.texto === siguiente.texto) {
			sonarToque();
			setFallos(0);
			const nuevas = [...colocadas, s];
			setColocadas(nuevas);
			if (nuevas.length === ronda.silabas.length && !completaRef.current) {
				completaRef.current = true;
				useGuideStore.getState().reaccionar('feliz');
				setTimeout(() => {
					sonarAcierto();
					decir(ronda.meta);
				}, 700);
				setTimeout(() => alTerminar(huboError, ronda.meta.texto), PAUSA_TRAS_ACIERTO + 1200);
			}
		} else {
			sonarToque();
			useGuideStore.getState().reaccionar('animo');
			setFallos((f) => f + 1);
			setHuboError(true);
		}
	};

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-8">
			<PreguntaVoz texto="Arma la palabra." retraso={1800} />
			<button
				type="button"
				onClick={() => decir(ronda.meta)}
				aria-label="Escuchar la palabra"
				className="relative w-40 h-40 sm:w-52 sm:h-52 rounded-card border-4 border-borderStrong bg-surface p-3 shadow-card cursor-pointer active:scale-95 transition-transform"
			>
				<img src={ronda.meta.pictogramaUrl} alt="" className="w-full h-full object-contain" />
				<Volume2 className="absolute bottom-2 right-2 w-9 h-9 p-1.5 rounded-full bg-accent text-onAccent border-2 border-borderStrong" aria-hidden />
			</button>
			<div className="flex items-center justify-center gap-3 sm:gap-4" role="group" aria-label="La palabra que armas">
				{ronda.silabas.map((_, i) => {
					const s = colocadas[i];
					return (
						<div key={i} className={`min-w-24 sm:min-w-36 h-24 sm:h-32 px-3 rounded-control border-4 flex items-center justify-center ${s ? 'border-statusOk bg-statusOk/15 animate-pop' : 'border-dashed border-borderStrong bg-app'}`}>
							{s ? <span className="text-4xl sm:text-6xl font-black text-primary">{s.texto}</span> : <span className="sr-only">Hueco {i + 1}</span>}
						</div>
					);
				})}
			</div>
			{!terminada && (
				<div className="flex flex-wrap items-stretch justify-center gap-4 sm:gap-6">
					{disponibles.map((s, i) => (
						<button key={`${s.texto}-${i}`} type="button" onClick={() => tocar(s)} aria-label={s.texto} className={`${claseOpcion(s === sugerida ? 'ayuda' : 'normal')} min-w-28 sm:min-w-40 min-h-24 sm:min-h-32`}>
							<span className="text-4xl sm:text-6xl font-black text-primary">{s.texto}</span>
						</button>
					))}
				</div>
			)}
		</div>
	);
};

const PAUSA_ENTRE_PALABRAS = 800;

/** ¿Cuántas palabras escuchaste? Se oye la frase y se elige el número, con fichas para quien no lee números. */
export const RondaCuenta: React.FC<RondaProps & { ronda: Extract<Ronda, { tipo: 'cuenta' }> }> = ({ ronda, alTerminar }) => {
	const hablar = useHablar();
	const decir = useDecirPalabra();
	const [fallos, setFallos] = useState<number[]>([]);
	const [acertada, setAcertada] = useState(false);
	const [reveladas, setReveladas] = useState(0);
	const ayuda = fallos.length >= FALLOS_PARA_AYUDA;
	// Las últimas versiones de alTerminar y ayuda, sin reiniciar los temporizadores de la revelación
	const terminarRef = useRef(alTerminar);
	const ayudaRef = useRef(ayuda);
	useEffect(() => {
		terminarRef.current = alTerminar;
		ayudaRef.current = ayuda;
	});

	const decirFrase = useCallback(() => {
		if (ronda.audioUrl) usePlayerStore.getState().playAudio(ronda.audioUrl, { alFallar: () => hablar(ronda.frase) });
		else hablar(ronda.frase);
	}, [hablar, ronda.audioUrl, ronda.frase]);

	// Primero la pregunta y después la frase, para que quien no lee sepa qué hacer
	useEffect(() => {
		const id = setTimeout(decirFrase, 3200);
		return () => clearTimeout(id);
	}, [decirFrase]);

	// Tras acertar, las palabras aparecen una por una mientras se dicen
	useEffect(() => {
		if (!acertada) return;
		const ids: ReturnType<typeof setTimeout>[] = [];
		ronda.palabras.forEach((p, i) => {
			ids.push(
				setTimeout(() => {
					setReveladas(i + 1);
					decir(p);
				}, 600 + i * PAUSA_ENTRE_PALABRAS)
			);
		});
		ids.push(setTimeout(() => terminarRef.current(ayudaRef.current, ronda.frase), 600 + ronda.palabras.length * PAUSA_ENTRE_PALABRAS + PAUSA_TRAS_ACIERTO));
		return () => ids.forEach(clearTimeout);
	}, [acertada, decir, ronda.palabras, ronda.frase]);

	const elegir = (n: number) => {
		if (acertada) return;
		if (n === ronda.correcta) {
			setAcertada(true);
			sonarAcierto();
			useGuideStore.getState().reaccionar('feliz');
		} else {
			sonarToque();
			useGuideStore.getState().reaccionar('animo');
			setFallos((f) => [...f, n]);
		}
	};

	return (
		<div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-8">
			<PreguntaVoz texto="¿Cuántas palabras escuchaste?" />
			<button
				type="button"
				onClick={decirFrase}
				aria-label="Escuchar"
				className="min-h-20 sm:min-h-24 px-8 sm:px-12 rounded-full bg-accent text-onAccent border-4 border-borderStrong flex items-center gap-4 text-3xl sm:text-4xl font-black cursor-pointer hover:bg-accent-hover active:scale-95 transition-all shadow-card"
			>
				<Volume2 className="w-10 h-10 sm:w-12 sm:h-12" aria-hidden />
				<Volume2 className="w-7 h-7 sm:w-9 sm:h-9 opacity-60" aria-hidden />
			</button>

			<div className="flex flex-wrap items-stretch justify-center gap-4 sm:gap-6 w-full">
				{ronda.opciones.map((n) => {
					const estado = acertada && n === ronda.correcta ? 'acierto' : ayuda && !acertada && n === ronda.correcta ? 'ayuda' : fallos.includes(n) ? 'error' : 'normal';
					return (
						<button key={n} type="button" onClick={() => elegir(n)} aria-label={`${n} ${n === 1 ? 'palabra' : 'palabras'}`} className={`${claseOpcion(estado)} min-w-28 sm:min-w-40 min-h-32 sm:min-h-44`}>
							<span className="text-5xl sm:text-7xl font-black text-primary" aria-hidden>{n}</span>
							<span className="flex flex-wrap items-center justify-center gap-1.5 max-w-28 sm:max-w-40" aria-hidden>
								{Array.from({ length: n }, (_, i) => (
									<span key={i} className="block w-4 h-4 sm:w-6 sm:h-6 rounded-full bg-brand border-2 border-borderStrong" />
								))}
							</span>
						</button>
					);
				})}
			</div>

			{acertada && (
				<div className="flex flex-wrap items-center justify-center gap-3 bg-surface/90 rounded-card p-3 min-h-24 sm:min-h-32" aria-label={ronda.frase}>
					{ronda.palabras.slice(0, reveladas).map((p, i) => (
						<div key={i} className="w-20 h-20 sm:w-28 sm:h-28 rounded-control border-4 border-statusOk bg-statusOk/15 flex items-center justify-center animate-pop">
							<FichaPalabra p={p} className="p-1" />
						</div>
					))}
				</div>
			)}
		</div>
	);
};

/** El osito nota que el niño se está frustrando y le ofrece descansar o seguir, con dos botones de ícono. */
const OfertaDescanso: React.FC<{ alElegir: (descansar: boolean) => void }> = ({ alElegir }) => {
	const hablar = useHablar();
	useEffect(() => {
		const id = setTimeout(() => hablar('Descansemos un momento.', 'descansemos'), 400);
		return () => clearTimeout(id);
	}, [hablar]);
	// Al abrir, el foco va a la primera acción; Escape equivale a «Seguir jugando» (la acción de cerrar)
	const descansarRef = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		descansarRef.current?.focus();
	}, []);
	useEffect(() => {
		const alTeclear = (e: KeyboardEvent) => {
			if (e.key === 'Escape') alElegir(false);
		};
		window.addEventListener('keydown', alTeclear);
		return () => window.removeEventListener('keydown', alTeclear);
	}, [alElegir]);
	return (
		<div role="dialog" aria-modal="true" aria-label="¿Descansamos?" className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 animate-fadeIn">
			<div className="flex flex-col items-center gap-6 rounded-card bg-surface border-4 border-accent shadow-card p-6 sm:p-10">
				<span className="block w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-app p-2 overflow-hidden" role="img" aria-label="Osito">
					<OsoCabeza ojosFelices boca="HAPPY" />
				</span>
				<div className="flex items-center gap-5">
					<button
						type="button"
						ref={descansarRef} onClick={() => alElegir(true)}
						aria-label="Descansar"
						className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-btnHablar-bg text-btnHablar-text border-4 border-borderStrong flex items-center justify-center cursor-pointer active:scale-95 transition-transform shadow-card"
					>
						<Leaf className="w-14 h-14 sm:w-20 sm:h-20" aria-hidden />
					</button>
					<button
						type="button"
						onClick={() => alElegir(false)}
						aria-label="Seguir jugando"
						className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-accent text-onAccent border-4 border-borderStrong flex items-center justify-center cursor-pointer active:scale-95 transition-transform shadow-card"
					>
						<Play className="w-14 h-14 sm:w-20 sm:h-20 fill-current" aria-hidden />
					</button>
				</div>
			</div>
		</div>
	);
};

/** Actividades que siguen a cada cuento: se arman con sus palabras y se hacen con voz e imágenes. */
export const ActividadesView: React.FC = () => {
	const { nivelId = '', cuentoId } = useParams();
	const navigate = useNavigate();
	const cuento = useCuento(cuentoId);
	const cuentos = useCuentos();
	const activeStudentId = useAuthStore((s) => s.activeStudentId);
	const supervision = useAuthStore((s) => s.supervision);

	const [vuelta, setVuelta] = useState(0);
	const [indice, setIndice] = useState(0);
	const [sinAyuda, setSinAyuda] = useState(0);
	const [terminado, setTerminado] = useState(false);
	const [stickerNuevo, setStickerNuevo] = useState<number | null>(null);
	const coleccion = useColeccion(activeStudentId);
	// Palabras en las que necesitó ayuda: se guardan para que la docente sepa qué le cuesta
	const dificiles = useRef<string[]>([]);
	// El juego se adapta: si pide ayuda dos veces seguidas, ofrece descansar y pasa a dos opciones
	const seguidasConAyuda = useRef(0);
	const seguidasSinAyuda = useRef(0);
	const descansoOfrecido = useRef(false);
	const [facil, setFacil] = useState(false);
	const [ofreceDescanso, setOfreceDescanso] = useState(false);
	const [huboDescanso, setHuboDescanso] = useState(false);
	const pocasOpciones = useAjustesStore((s) => s.pocasOpciones);
	const abrirCalma = useCalmaStore((s) => s.abrir);
	const registrosPropios = useRegistrosDeAlumno(activeStudentId);
	const juegosEnPausa = useEnPausa(activeStudentId, 'juegos');

	// Las palabras que a este niño le cuestan (de todos sus juegos) se trabajan primero
	const cuestan = cuentos && registrosPropios ? palabrasDificiles(resultadosDeRegistros(registrosPropios, cuentos), 8).map((d) => d.palabra) : [];
	const rondas = cuento && cuentos ? generarRondas(cuento, cuentos.filter((c) => c.estado === 'publicado' && c.id !== cuento.id), vuelta, cuestan) : null;
	const total = rondas?.length ?? 0;
	const volver = () => navigate(ROUTES.catalogo(nivelId));

	const alTerminarRonda = async (conAyuda: boolean, tema?: string) => {
		if (conAyuda && tema) dificiles.current.push(tema);
		if (conAyuda) {
			seguidasConAyuda.current += 1;
			seguidasSinAyuda.current = 0;
		} else {
			seguidasSinAyuda.current += 1;
			seguidasConAyuda.current = 0;
		}
		const quedanJuegos = indice + 1 < total;
		if (seguidasConAyuda.current >= 2 && quedanJuegos) {
			setFacil(true);
			if (!descansoOfrecido.current) {
				descansoOfrecido.current = true;
				setOfreceDescanso(true);
			}
		} else if (facil && seguidasSinAyuda.current >= 2) {
			// Volvió a ir bien: el osito lo celebra y los juegos vuelven a tres opciones
			setFacil(false);
			useGuideStore.getState().reaccionar('baile');
		}
		const aciertos = sinAyuda + (conAyuda ? 0 : 1);
		setSinAyuda(aciertos);
		if (indice + 1 < total) {
			setIndice(indice + 1);
			return;
		}
		// Gana un sticker la primera vez que completa las actividades de este cuento
		// Sin ninguna ronda resuelta sin ayuda no hay premio ni celebración: el registro se guarda igual (aciertos 0).
		const esPrimera = !!cuento?.id && !coleccion.cuentosConActividad.has(cuento.id);
		setStickerNuevo(aciertos > 0 && esPrimera && !supervision ? coleccion.siguiente : null);
		setTerminado(true);
		if (aciertos > 0) {
			sonarAcierto();
			useGuideStore.getState().reaccionar('baile');
		}
		if (activeStudentId && cuento && !supervision) {
			try {
				await crearRegistro({
					alumnoId: activeStudentId,
					tipo: 'actividad',
					cuentoId: cuento.id,
					aciertos,
					total,
					dificiles: [...new Set(dificiles.current)],
					...(huboDescanso ? { descanso: true } : {}),
					detalle: `Actividades de «${cuento.titulo}»: ${aciertos} de ${total} sin ayuda`,
					lugar: lugarDeLaSesion(useAuthStore.getState().sessionType),
					fecha: new Date().toISOString(),
				});
			} catch (error) {
				console.warn('No se pudo guardar el registro de las actividades', error);
			}
		}
	};

	const reiniciar = () => {
		setVuelta((v) => v + 1);
		setIndice(0);
		setSinAyuda(0);
		setStickerNuevo(null);
		dificiles.current = [];
		seguidasConAyuda.current = 0;
		seguidasSinAyuda.current = 0;
		descansoOfrecido.current = false;
		setFacil(false);
		setHuboDescanso(false);
		setTerminado(false);
	};

	// Los juegos en pausa (la docente los apagó un rato): se vuelve a los cuentos sin ningún aviso
	if (juegosEnPausa) return <Navigate to={ROUTES.catalogo(nivelId)} replace />;

	if (cuento === null) {
		return (
			<LayoutEstudiante onVolver={volver}>
				<main className="flex-1 flex flex-col items-center justify-center gap-8 p-6 text-center">
					<OsoBurbuja mensaje="No encontré ese cuento" size="lg" hablarAlAparecer />
					<Button variant="accent" size="xl" onClick={volver}>
						<BookOpen className="w-8 h-8" aria-hidden />
						Ver cuentos
					</Button>
				</main>
			</LayoutEstudiante>
		);
	}

	if (!cuento || !rondas) {
		return (
			<LayoutEstudiante onVolver={volver}>
				<main className="flex-1 flex items-center justify-center">
					<p className="text-3xl font-black text-primary">Un momento…</p>
				</main>
			</LayoutEstudiante>
		);
	}

	if (total === 0) {
		return (
			<LayoutEstudiante onVolver={volver}>
				<main className="flex-1 flex flex-col items-center justify-center gap-6 p-6 text-center">
					<OsoBurbuja mensaje="Pronto habrá juegos aquí" clave="pronto" size="md" />
					<Button variant="accent" size="xl" onClick={volver}>
						<BookOpen className="w-8 h-8" aria-hidden />
						Otro cuento
					</Button>
				</main>
			</LayoutEstudiante>
		);
	}

	if (terminado) {
		return <CierreActividades aciertos={sinAyuda} total={total} stickerNuevo={stickerNuevo} alReiniciar={reiniciar} alVolver={volver} alInicio={() => navigate(ROUTES.menu)} />;
	}

	const rondaBase = rondas[indice];
	const ronda = pocasOpciones || facil ? reducirRonda(rondaBase) : rondaBase;
	return (
		<LayoutEstudiante
			onVolver={volver}
			osito={{ tipo: 'actor', lado: 'izquierda', mensaje: '¡Vamos a jugar!', callado: true, reaccionInicial: 'saludo', tiempoVisible: 6000, retraso: 900, posicion: 'max-lg:hidden bottom-28 left-4' }}
		>
			<main className="relative flex-1 w-full max-w-5xl mx-auto px-4 py-4 sm:py-6 flex flex-col items-center gap-4">
				<h1 className="sr-only">Actividades de {cuento.titulo}</h1>
				{ofreceDescanso && (
					<OfertaDescanso
						alElegir={(descansar) => {
							setOfreceDescanso(false);
							if (descansar) {
								setHuboDescanso(true);
								abrirCalma('descanso');
							}
						}}
					/>
				)}
				<ol className="flex items-center justify-center gap-3 bg-surface/90 rounded-full px-5 py-2" aria-label={`Juego ${indice + 1} de ${total}`}>
					{rondas.map((_, i) => (
						<li key={i} aria-hidden className={`rounded-full border-2 border-borderStrong transition-all ${i === indice ? 'w-6 h-6 bg-accent border-brand' : i < indice ? 'w-4 h-4 bg-brand' : 'w-4 h-4 bg-surface'}`} />
					))}
				</ol>
				{ofreceDescanso ? null : ronda.tipo === 'arma' ? (
					<RondaArmar key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				) : ronda.tipo === 'cuenta' ? (
					<RondaCuenta key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				) : ronda.tipo === 'ordena' ? (
					<RondaOrdenar key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				) : ronda.tipo === 'sonido' ? (
					<RondaSonido key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				) : ronda.tipo === 'memoria' ? (
					<RondaMemoria key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				) : ronda.tipo === 'completa' ? (
					<RondaCompleta key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				) : (
					<RondaElegir key={`${vuelta}-${indice}`} ronda={ronda} alTerminar={alTerminarRonda} />
				)}
			</main>
		</LayoutEstudiante>
	);
};
