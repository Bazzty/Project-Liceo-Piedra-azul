import { create } from 'zustand';
import { alVencerLaSesionDelAlumno, borrarSesionAlumno, guardarSesionAlumno, leerSesionAlumno, salir } from '@/api/alumno';
import { olvidarSesionDelServidor } from '@/api/servidor';
import { decir } from '@/shared/hooks/useHablar';

export type Role = 'admin' | 'docente' | 'estudiante' | null;
export type SessionType = 'aula' | 'casa' | null;

/** Dónde está el niño según cómo entró: en el aula del liceo o en casa. Es lo que queda en su registro. */
export const lugarDeLaSesion = (tipo: SessionType): 'liceo' | 'casa' => (tipo === 'aula' ? 'liceo' : 'casa');

export interface User {
  id: string;
  nombre: string;
  email: string;
  role: Exclude<Role, null>;
  /** La cuenta tiene una contraseña temporal: debe cambiarla antes de usar el panel. */
  debeCambiarClave: boolean;
  /** Docente con permiso para aprobar o devolver cuentos (la administración siempre puede). */
  revisaCuentos: boolean;
}

/** Lo que hace falta para dejar entrar a un niño después de que el servidor lo reconoció. */
export interface EntradaDeAlumno {
  token: string;
  ingresoId: string;
  estudianteId: string;
  lugar: 'casa' | 'aula';
}

export interface AuthState {
  activeStudentId: string | null;
  /** Token del niño (no el de la docente): lo guarda también localStorage para sobrevivir a una recarga. */
  alumnoToken: string | null;
  ingresoId: string | null;
  /** Tras recargar con el token de un niño guardado, se está preguntando al servidor quién es. */
  retomandoAlumno: boolean;
  /** La docente está viendo la pantalla de un niño para acompañarlo: no se registra actividad. */
  supervision: boolean;
  role: Role;
  sessionType: SessionType;
  user: User | null;
  /** Al recargar la página con un token guardado, se está preguntando al servidor de quién es: las guardas esperan. */
  retomandoSesion: boolean;
  setActiveStudentId: (studentId: string | null) => void;
  iniciarSupervision: (alumnoId: string) => void;
  terminarSupervision: () => void;
  setRole: (role: Role) => void;
  setSessionType: (type: SessionType) => void;
  /** El servidor reconoció al niño: queda como el alumno activo de esta sesión (casa o aula). */
  entrarAlumno: (entrada: EntradaDeAlumno) => void;
  /** El niño sale (o su token venció): se olvida de él, pero la cuenta de la docente, si la hay, sigue. */
  cerrarSesionAlumno: () => void;
  login: (userData: User) => void;
  /** La contraseña ya se cambió: el panel deja de pedirla. */
  marcarClaveCambiada: () => void;
  logout: () => void;
}

// Restos de la antigua sesión de aula (laboratorio): se limpian para no dejar datos sin uso en el equipo.
try {
  for (const clave of ['isClassroomSessionActive', 'classroomSessionExpiry', 'sesionAula']) localStorage.removeItem(clave);
} catch {
  // Sin almacenamiento: no hay nada que limpiar.
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  activeStudentId: null,
  alumnoToken: null,
  ingresoId: null,
  retomandoAlumno: false,
  supervision: false,
  role: null,
  sessionType: null,
  user: null,
  retomandoSesion: false,
  setActiveStudentId: (studentId) => set({ activeStudentId: studentId }),
  iniciarSupervision: (alumnoId) => set({ activeStudentId: alumnoId, supervision: true, sessionType: 'aula' }),
  terminarSupervision: () => set({ activeStudentId: null, supervision: false, sessionType: null }),
  setRole: (role) => set({ role }),
  setSessionType: (type) => set({ sessionType: type }),
  entrarAlumno: (entrada) => {
    guardarSesionAlumno({ token: entrada.token, ingresoId: entrada.ingresoId, estudianteId: entrada.estudianteId, lugar: entrada.lugar });
    set((s) => ({
      activeStudentId: entrada.estudianteId,
      alumnoToken: entrada.token,
      ingresoId: entrada.ingresoId,
      supervision: false,
      // Si en este computador ya ingresó una docente, su rol no se pisa: el niño solo usa las pantallas del alumno.
      role: s.user ? s.role : 'estudiante',
      sessionType: entrada.lugar,
      retomandoAlumno: false,
    }));
  },
  cerrarSesionAlumno: () => {
    borrarSesionAlumno();
    set((s) => ({
      activeStudentId: null,
      alumnoToken: null,
      ingresoId: null,
      supervision: false,
      role: s.user ? s.role : null,
      sessionType: null,
      retomandoAlumno: false,
    }));
  },
  login: (userData) => {
    set({ user: userData, role: userData.role, retomandoSesion: false });
  },
  marcarClaveCambiada: () => {
    set((estado) => (estado.user ? { user: { ...estado.user, debeCambiarClave: false } } : {}));
  },
  logout: () => {
    // Si había un niño con sesión, se cierra también en el servidor (antes se manda lo pendiente: después su token ya no vale).
    const tokenDelNino = get().alumnoToken ?? leerSesionAlumno()?.token ?? null;
    if (tokenDelNino) {
      borrarSesionAlumno();
      // Import dinámico: la cola importa este store.
      void import('@/sync/colaAlumno')
        .then((m) => m.enviarPendientes())
        .catch(() => 0)
        .finally(() => void salir(tokenDelNino));
    }
    olvidarSesionDelServidor();
    set({
      activeStudentId: null,
      alumnoToken: null,
      ingresoId: null,
      supervision: false,
      role: null,
      sessionType: null,
      user: null,
      retomandoSesion: false,
    });
  },
}));

// Si el servidor dice que el token del niño ya no vale, se cierra su sesión: las guardas lo llevan al inicio.
alVencerLaSesionDelAlumno(() => {
  if (useAuthStore.getState().alumnoToken) {
    // El niño no lee: se le dice con voz por qué volvió a la entrada.
    decir('Vuelve a entrar con tu código.');
    useAuthStore.getState().cerrarSesionAlumno();
  }
});
