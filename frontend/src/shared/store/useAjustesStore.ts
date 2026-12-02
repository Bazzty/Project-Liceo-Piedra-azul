import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type VelocidadBarrido = 'lento' | 'normal' | 'rapido';

export type PasoAgenda = 'leer' | 'hablar' | 'estrellas';

/** Lo que se guarda para cada niño: no se arrastra de un niño al siguiente en el mismo equipo. La agenda NO va aquí: es de la clase. */
export interface AjustesPorAlumno {
  sonido: boolean;
  barridoVelocidad: VelocidadBarrido;
}

const AGENDA_INICIAL: [PasoAgenda, PasoAgenda] = ['leer', 'hablar'];

export interface AjustesState {
  /** Niño cuyos ajustes (sonido, velocidad del barrido y agenda) están cargados; `null` = sin niño (la docente). */
  alumnoId: string | null;
  porAlumno: Record<string, AjustesPorAlumno>;
  /** Agenda de la clase: la que deja la docente y la que ve todo niño que no tiene una propia. */
  agendaClase: [PasoAgenda, PasoAgenda];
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
  /** Agenda visual "Primero – Después" que deja la docente. */
  agenda: [PasoAgenda, PasoAgenda];
  setSonido: (v: boolean) => void;
  setMovimiento: (v: boolean) => void;
  setVozLenta: (v: boolean) => void;
  setBarrido: (v: boolean) => void;
  setBarridoVelocidad: (v: VelocidadBarrido) => void;
  setPocasOpciones: (v: boolean) => void;
  setAgenda: (a: [PasoAgenda, PasoAgenda]) => void;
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
        agendaClase: AGENDA_INICIAL,
        cargarAlumno: (alumnoId) => {
          const { porAlumno, agendaClase } = get();
          const propios = alumnoId ? porAlumno[alumnoId] : undefined;
          set({
            alumnoId,
            sonido: propios?.sonido ?? true,
            barridoVelocidad: propios?.barridoVelocidad ?? 'normal',
            agenda: agendaClase,
          });
        },
        sonido: true,
        movimiento: true,
        vozLenta: false,
        barrido: false,
        barridoVelocidad: 'normal',
        pocasOpciones: false,
        agenda: AGENDA_INICIAL,
        setSonido: (sonido) => cambiar({ sonido }),
        setMovimiento: (movimiento) => set({ movimiento }),
        setVozLenta: (vozLenta) => set({ vozLenta }),
        setBarrido: (barrido) => set({ barrido }),
        setBarridoVelocidad: (barridoVelocidad) => cambiar({ barridoVelocidad }),
        setPocasOpciones: (pocasOpciones) => set({ pocasOpciones }),
        // La agenda es de la clase (la deja la docente): nunca se guarda a nombre del último niño que usó el equipo.
        setAgenda: (agenda) => set({ agenda, agendaClase: agenda }),
      };
    },
    {
      name: 'ajustes-estudiante',
      version: 1,
      // v0 guardaba sonido, agenda y velocidad del barrido para todo el equipo: la agenda pasa a ser la de la clase y
      // el resto vuelve a los valores por defecto (no se sabe de qué niño eran).
      migrate: (guardado, version) => {
        const previo = (guardado ?? {}) as Partial<AjustesState>;
        if (version >= 1) return previo as AjustesState;
        return {
          ...previo,
          alumnoId: null,
          porAlumno: {},
          agendaClase: previo.agenda ?? AGENDA_INICIAL,
          sonido: true,
          barridoVelocidad: 'normal',
        } as AjustesState;
      },
    },
  ),
);
