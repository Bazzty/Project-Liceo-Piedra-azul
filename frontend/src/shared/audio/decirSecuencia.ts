import { audioDeTexto } from '@/shared/audio/audioDeTexto';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { usePlayerStore } from '@/shared/store/usePlayerStore';

export interface ElementoDeVoz {
  texto: string;
  /** Grabación de ese elemento. Si falta o falla se prueba la que tenga ese mismo texto (audiosPorTexto.json) y, al final, la voz del navegador. */
  audioUrl?: string;
}

const ESPERA_MAXIMA_MS = 5000;
/** Tope de un archivo de audio: si no termina ni se corta, se da por fallido y sigue la voz de respaldo. */
export const TOPE_ARCHIVO_MS = 10000;

/** Reproduce por el store del reproductor (una sola voz a la vez, misma velocidad). `false` si hay que usar el respaldo. */
const reproducirArchivo = (url: string, cancelada?: () => boolean) =>
  new Promise<boolean>((resolve) => {
    let hecho = false;
    let audio: HTMLAudioElement | null = null;
    const alAcabar = () => terminar(true);
    // El vigilante existe antes de pedir el audio: si falla de inmediato, `alFallar` ya necesita `terminar`.
    const vigilante = setInterval(() => {
      if (cancelada?.()) {
        usePlayerStore.getState().stopAudio();
        terminar(true);
      }
    }, 100);
    const tope = setTimeout(() => {
      usePlayerStore.getState().stopAudio();
      terminar(false);
    }, TOPE_ARCHIVO_MS);
    function terminar(sono: boolean) {
      if (hecho) return;
      hecho = true;
      clearInterval(vigilante);
      clearTimeout(tope);
      audio?.removeEventListener('ended', alAcabar);
      audio?.removeEventListener('pause', alAcabar);
      resolve(sono);
    }
    const store = usePlayerStore.getState();
    store.playAudio(url, { alFallar: () => terminar(false) });
    audio = usePlayerStore.getState().activeAudioInstance;
    if (!audio) return terminar(false);
    // `pause` cubre que otro audio o stopAudio lo corten: no se vuelve a leer encima
    audio.addEventListener('ended', alAcabar, { once: true });
    audio.addEventListener('pause', alAcabar, { once: true });
  });

const leerEnVoz = (texto: string, lenta: boolean) =>
  new Promise<void>((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return resolve();
    const voz = new SpeechSynthesisUtterance(texto);
    voz.lang = 'es-CL';
    voz.rate = lenta ? 0.65 : 0.85;
    voz.pitch = 1.1;
    const fin = setTimeout(() => {
      window.speechSynthesis.cancel();
      resolve();
    }, ESPERA_MAXIMA_MS);
    voz.onend = voz.onerror = () => {
      clearTimeout(fin);
      resolve();
    };
    window.speechSynthesis.speak(voz);
  });

/**
 * Dice varios elementos uno tras otro, esperando a que termine cada uno (no a un tiempo fijo).
 * `alDecir` avisa cuál está sonando, para marcarlo en pantalla. `cancelada()` permite cortar a la mitad.
 */
export async function decirSecuencia(
  elementos: ElementoDeVoz[],
  opciones: { alDecir?: (indice: number | null) => void; cancelada?: () => boolean } = {},
) {
  const { sonido, vozLenta } = useAjustesStore.getState();
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  for (let i = 0; i < elementos.length; i += 1) {
    if (opciones.cancelada?.()) break;
    opciones.alDecir?.(i);
    if (sonido) {
      const { texto, audioUrl } = elementos[i];
      const grabaciones = [audioUrl, audioDeTexto(texto)].filter((u, k, todas): u is string => Boolean(u) && todas.indexOf(u) === k);
      let sono = false;
      for (const url of grabaciones) {
        sono = await reproducirArchivo(url, opciones.cancelada);
        if (sono) break;
      }
      if (!sono && !opciones.cancelada?.()) await leerEnVoz(texto, vozLenta);
    } else {
      await new Promise((r) => setTimeout(r, 700));
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!opciones.cancelada?.()) opciones.alDecir?.(null);
}
