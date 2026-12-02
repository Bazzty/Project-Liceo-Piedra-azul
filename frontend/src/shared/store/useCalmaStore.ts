import { create } from 'zustand';
import { detenerAmbiente, iniciarAmbiente, ponerVolumen, VOLUMEN_INICIAL, type Ambiente, type NivelVolumen } from '@/shared/components/calma/sonidosCalma';

/** Zona de calma: cualquier pantalla puede abrirla (p. ej. el osito cuando el niño se frustra). */
interface CalmaState {
  abierta: boolean;
  /** Desde dónde se abrió (queda en el registro de la docente). */
  origen: string;
  abrir: (origen?: string) => void;
  cerrar: () => void;
  /** Sonido de calma que está sonando (sigue sonando al cambiar de actividad; se corta al cerrar la calma). */
  ambiente: Ambiente | null;
  volumen: NivelVolumen;
  sonar: (ambiente: Ambiente) => void;
  parar: () => void;
  setVolumen: (nivel: NivelVolumen) => void;
}

export const useCalmaStore = create<CalmaState>()((set, get) => ({
  abierta: false,
  origen: 'menu',
  // Se acepta cualquier cosa: `abrir` también se pasa directo como onClick y entonces llega el evento
  abrir: (origen) => set({ abierta: true, origen: typeof origen === 'string' && origen ? origen.slice(0, 40) : 'menu' }),
  cerrar: () => {
    detenerAmbiente();
    set({ abierta: false, ambiente: null });
  },
  ambiente: null,
  volumen: VOLUMEN_INICIAL,
  sonar: (ambiente) => {
    const ok = iniciarAmbiente(ambiente, get().volumen);
    set({ ambiente: ok ? ambiente : null });
  },
  parar: () => {
    detenerAmbiente();
    set({ ambiente: null });
  },
  setVolumen: (volumen) => {
    ponerVolumen(volumen);
    set({ volumen });
  },
}));
