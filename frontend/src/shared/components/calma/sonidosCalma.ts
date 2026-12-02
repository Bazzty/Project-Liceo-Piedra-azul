import { useAjustesStore } from '@/shared/store/useAjustesStore';

/**
 * Sonidos de calma generados con Web Audio (ruido filtrado con un vaivén lento; sin archivos ni derechos de terceros).
 * Hay un solo ambiente sonando a la vez; seguirá sonando mientras el niño cambia de actividad hasta que se detenga.
 */

export type Ambiente = 'lluvia' | 'mar' | 'bosque' | 'suave';
export type NivelVolumen = 1 | 2 | 3;

export const AMBIENTES: Ambiente[] = ['lluvia', 'mar', 'bosque', 'suave'];
export const VOLUMEN_INICIAL: NivelVolumen = 2;
/** Volumen real de cada paso: bajo a propósito, un sonido de calma nunca debe asustar. */
const GANANCIA: Record<NivelVolumen, number> = { 1: 0.12, 2: 0.25, 3: 0.45 };
const ENTRADA_S = 1.5;
const SALIDA_S = 0.5;

interface Motor {
  ctx: AudioContext;
  maestro: GainNode;
  fuentes: { stop: (cuando?: number) => void }[];
  pajaros: ReturnType<typeof setTimeout> | null;
}

let motor: Motor | null = null;

const contextoNuevo = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return AC ? new AC() : null;
};

/** Ruido de 4 s para repetir sin cortes: blanco, o marrón (más grave y suave) si `marron`. */
const crearRuido = (ctx: AudioContext, marron: boolean): AudioBuffer => {
  const largo = Math.round(ctx.sampleRate * 4);
  const buffer = ctx.createBuffer(1, largo, ctx.sampleRate);
  const datos = buffer.getChannelData(0);
  let ultimo = 0;
  for (let i = 0; i < largo; i++) {
    const blanco = Math.random() * 2 - 1;
    if (marron) {
      ultimo = (ultimo + 0.02 * blanco) / 1.02;
      datos[i] = ultimo * 3.5;
    } else datos[i] = blanco;
  }
  return buffer;
};

/** Un oscilador lento que mueve un parámetro (lo que hace que el sonido «respire»). */
const vaiven = (m: Motor, parametro: AudioParam, hz: number, profundidad: number) => {
  const lfo = m.ctx.createOscillator();
  const ganancia = m.ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.value = hz;
  ganancia.gain.value = profundidad;
  lfo.connect(ganancia).connect(parametro);
  lfo.start();
  m.fuentes.push(lfo);
};

const ruidoFiltrado = (m: Motor, marron: boolean, filtros: { tipo: BiquadFilterType; frecuencia: number; q?: number }[], nivel: number) => {
  const fuente = m.ctx.createBufferSource();
  fuente.buffer = crearRuido(m.ctx, marron);
  fuente.loop = true;
  let ultimo: AudioNode = fuente;
  const creados: BiquadFilterNode[] = [];
  for (const f of filtros) {
    const filtro = m.ctx.createBiquadFilter();
    filtro.type = f.tipo;
    filtro.frequency.value = f.frecuencia;
    if (f.q) filtro.Q.value = f.q;
    ultimo.connect(filtro);
    ultimo = filtro;
    creados.push(filtro);
  }
  const ganancia = m.ctx.createGain();
  ganancia.gain.value = nivel;
  ultimo.connect(ganancia).connect(m.maestro);
  fuente.start();
  m.fuentes.push(fuente);
  return { ganancia, filtros: creados };
};

/** Un trino suave y corto, de vez en cuando. */
const trinar = (m: Motor) => {
  const t = m.ctx.currentTime;
  const base = 1800 + Math.random() * 900;
  for (let i = 0; i < 2; i++) {
    const osc = m.ctx.createOscillator();
    const g = m.ctx.createGain();
    osc.type = 'sine';
    const inicio = t + i * 0.16;
    osc.frequency.setValueAtTime(base, inicio);
    osc.frequency.exponentialRampToValueAtTime(base * 1.25, inicio + 0.12);
    g.gain.setValueAtTime(0.0001, inicio);
    g.gain.exponentialRampToValueAtTime(0.05, inicio + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.14);
    osc.connect(g).connect(m.maestro);
    osc.start(inicio);
    osc.stop(inicio + 0.2);
  }
};

const programarPajaros = (m: Motor) => {
  m.pajaros = setTimeout(() => {
    if (motor !== m) return;
    trinar(m);
    programarPajaros(m);
  }, 3500 + Math.random() * 4500);
};

const armar = (m: Motor, ambiente: Ambiente) => {
  switch (ambiente) {
    case 'lluvia': {
      const { ganancia } = ruidoFiltrado(m, false, [{ tipo: 'highpass', frecuencia: 900 }, { tipo: 'lowpass', frecuencia: 7000 }], 0.5);
      vaiven(m, ganancia.gain, 0.12, 0.08);
      break;
    }
    case 'mar': {
      const { ganancia, filtros } = ruidoFiltrado(m, true, [{ tipo: 'lowpass', frecuencia: 700 }], 0.8);
      // Una ola cada ~9 s: sube y baja el volumen y se abre y cierra el filtro
      vaiven(m, ganancia.gain, 0.11, 0.35);
      vaiven(m, filtros[0].frequency, 0.11, 250);
      break;
    }
    case 'bosque': {
      const { filtros } = ruidoFiltrado(m, true, [{ tipo: 'bandpass', frecuencia: 450, q: 0.6 }], 0.6);
      vaiven(m, filtros[0].frequency, 0.07, 160);
      programarPajaros(m);
      break;
    }
    case 'suave':
      ruidoFiltrado(m, true, [{ tipo: 'lowpass', frecuencia: 1100 }], 0.9);
      break;
  }
};

/** Empieza a sonar (con entrada suave). Devuelve `false` si no se pudo: sonido apagado en los ajustes o sin Web Audio. */
export function iniciarAmbiente(ambiente: Ambiente, volumen: NivelVolumen): boolean {
  if (!useAjustesStore.getState().sonido) return false;
  detenerAmbiente();
  const ctx = contextoNuevo();
  if (!ctx) return false;
  if (ctx.state === 'suspended') void ctx.resume();
  const maestro = ctx.createGain();
  maestro.gain.setValueAtTime(0.0001, ctx.currentTime);
  maestro.gain.linearRampToValueAtTime(GANANCIA[volumen], ctx.currentTime + ENTRADA_S);
  maestro.connect(ctx.destination);
  const m: Motor = { ctx, maestro, fuentes: [], pajaros: null };
  motor = m;
  armar(m, ambiente);
  return true;
}

/** Baja el volumen del que suena (3 pasos grandes). */
export function ponerVolumen(volumen: NivelVolumen): void {
  if (!motor) return;
  const { ctx, maestro } = motor;
  maestro.gain.cancelScheduledValues(ctx.currentTime);
  maestro.gain.setValueAtTime(maestro.gain.value, ctx.currentTime);
  maestro.gain.linearRampToValueAtTime(GANANCIA[volumen], ctx.currentTime + 0.3);
}

/** Apaga con una salida suave y libera el audio. No hace nada si no suena nada. */
export function detenerAmbiente(): void {
  const m = motor;
  if (!m) return;
  motor = null;
  if (m.pajaros) clearTimeout(m.pajaros);
  const { ctx, maestro } = m;
  maestro.gain.cancelScheduledValues(ctx.currentTime);
  maestro.gain.setValueAtTime(maestro.gain.value, ctx.currentTime);
  maestro.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + SALIDA_S);
  m.fuentes.forEach((f) => f.stop(ctx.currentTime + SALIDA_S));
  setTimeout(() => void ctx.close?.(), (SALIDA_S + 0.1) * 1000);
}

export const hayAmbienteSonando = () => motor !== null;
