import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type VelocidadBarrido = 'lento' | 'normal' | 'rapido';

/** Lo que se guarda para cada niño: no se arrastra de un niño al siguiente en el mismo equipo. (La agenda llega del servidor con el niño.) */
export interface AjustesPorAlumno {
  sonido: boolean;
  barridoVelocidad: VelocidadBarrido;
}

export interface AjustesState {
  /** Niño cuyos ajustes (sonido y velocidad del barrido) están cargados; `null` = sin niño (la docente). */
  alumnoId: string | null;
  porAlumno: Record<string, AjustesPorAlumno>;
  /** Carga los ajustes de ese niño, o los valores por defecto si aún no tiene. */
  cargarAlumno: (alumnoId: string | null) => void;
  /** Sonidos suaves y voz. Apagado = pantalla en silencio. */
  sonido: boolean;
  /** Animaciones. Apagado = pantalla quieta (además se respeta el ajuste del sistema). */
  movimiento: boolean;
  /** Voz más lenta, para niños que necesitan más tiempo. */
  vozLenta: boolean;
  /** Control con un solo botón: las opciones se recorren solas y se elige la marcada. */
  barrido: boolean;
  barridoVelocidad: VelocidadBarrido;
  /** Juegos con solo dos opciones en vez de tres. */
  pocasOpciones: boolean;
  setSonido: (v: boolean) => void;
  setMovimiento: (v: boolean) => void;
  setVozLenta: (v: boolean) => void;
  setBarrido: (v: boolean) => void;
  setBarridoVelocidad: (v: VelocidadBarrido) => void;
  setPocasOpciones: (v: boolean) => void;
}

export const useAjustesStore = create<AjustesState>()(
  persist(
    (set, get) => {
      /** Cambia un ajuste de los que van por niño: se aplica ahora y se guarda a nombre del niño activo. */
      const cambiar = (cambios: Partial<AjustesPorAlumno>) => {
        const { alumnoId, porAlumno, sonido, barridoVelocidad } = get();
        if (!alumnoId) {
          set(cambios);
          return;
        }
        const propios: AjustesPorAlumno = {
          ...{ sonido, barridoVelocidad },
          ...porAlumno[alumnoId],
          ...cambios,
        };
        set({ ...cambios, porAlumno: { ...porAlumno, [alumnoId]: propios } });
      };
      return {
        alumnoId: null,
        porAlumno: {},
        cargarAlumno: (alumnoId) => {
          const { porAlumno } = get();
          const propios = alumnoId ? porAlumno[alumnoId] : undefined;
          set({
            alumnoId,
            sonido: propios?.sonido ?? true,
            barridoVelocidad: propios?.barridoVelocidad ?? 'normal',
          });
        },
        sonido: true,
        movimiento: true,
        vozLenta: false,
        barrido: false,
        barridoVelocidad: 'normal',
        pocasOpciones: false,
        setSonido: (sonido) => cambiar({ sonido }),
        setMovimiento: (movimiento) => set({ movimiento }),
        setVozLenta: (vozLenta) => set({ vozLenta }),
        setBarrido: (barrido) => set({ barrido }),
        setBarridoVelocidad: (barridoVelocidad) => cambiar({ barridoVelocidad }),
        setPocasOpciones: (pocasOpciones) => set({ pocasOpciones }),
      };
    },
    {
      name: 'ajustes-estudiante',
      version: 2,
      // v0 guardaba sonido y velocidad del barrido para todo el equipo: vuelven a los valores por defecto (no se sabe de
      // qué niño eran). v1 guardaba además una agenda de la clase en el equipo: ahora llega del servidor con cada niño.
      migrate: (guardado, version) => {
        const previo = { ...(guardado ?? {}) } as Partial<AjustesState> & { agenda?: unknown; agendaClase?: unknown };
        delete previo.agenda;
        delete previo.agendaClase;
        if (version >= 1) return previo as AjustesState;
        return { ...previo, alumnoId: null, porAlumno: {}, sonido: true, barridoVelocidad: 'normal' } as AjustesState;
      },
    },
  ),
);
