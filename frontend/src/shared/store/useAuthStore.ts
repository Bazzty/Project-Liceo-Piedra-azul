import { create } from 'zustand';
import { alVencerLaSesionDelAlumno, borrarSesionAlumno, guardarSesionAlumno, leerSesionAlumno, salir, type PasoDeAgenda } from '@/api/alumno';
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

/** La clase abierta en el servidor, tal como la ve este computador: quién es, cuándo vence y la agenda que dejó la docente. */
export interface SesionAulaLocal {
  id: string;
  expiraAt: string;
  agenda: [PasoDeAgenda, PasoDeAgenda];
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
  /** Clase abierta en el servidor, si este computador la tiene activa. */
  sesionAula: SesionAulaLocal | null;
  /** Dónde estaba el niño que acaba de salir (o cuya sesión venció): a dónde se vuelve. */
  lugarAlSalir: SessionType;
  /** Tras recargar con el token de un niño guardado, se está preguntando al servidor quién es. */
  retomandoAlumno: boolean;
  /** La docente está viendo la pantalla de un niño para acompañarlo: no se registra actividad. */
  supervision: boolean;
  role: Role;
  sessionType: SessionType;
  user: User | null;
  /** Al recargar la página con un token guardado, se está preguntando al servidor de quién es: las guardas esperan. */
  retomandoSesion: boolean;
  isClassroomSessionActive: boolean;
  classroomSessionExpiry: string | null;
  isSessionExpiredModalOpen: boolean;
  setActiveStudentId: (studentId: string | null) => void;
  iniciarSupervision: (alumnoId: string) => void;
  terminarSupervision: () => void;
  setRole: (role: Role) => void;
  setSessionType: (type: SessionType) => void;
  activarSesionAula: (horas?: number) => void;
  /** La clase quedó abierta en el servidor: este computador la refleja hasta que venza o la docente la termine. */
  activarSesionAulaDelServidor: (sesion: SesionAulaLocal) => void;
  desactivarSesionAula: () => void;
  /** El servidor reconoció al niño: queda como el alumno activo de esta sesión (casa o aula). */
  entrarAlumno: (entrada: EntradaDeAlumno, sesionAula?: SesionAulaLocal | null) => void;
  /** El niño sale (o su token venció): se olvida de él, pero la cuenta de la docente, si la hay, sigue. */
  cerrarSesionAlumno: () => void;
  checkClassroomStatus: () => void;
  checkSessionTimeout: () => void;
  login: (userData: User) => void;
  /** La contraseña ya se cambió: el panel deja de pedirla. */
  marcarClaveCambiada: () => void;
  logout: () => void;
  openSessionExpiredModal: () => void;
  closeSessionExpiredModal: () => void;
}

const getStoredSessionStatus = (): boolean => {
  return localStorage.getItem('isClassroomSessionActive') === 'true';
};

const getStoredSessionExpiry = (): string | null => localStorage.getItem('classroomSessionExpiry');

/** Lee la sesión de aula guardada. Si figura activa pero ya venció (o no tiene una fecha válida), la deja desactivada y limpia localStorage: así una recarga de la página no revive una sesión que ya terminó. */
const leerSesionAulaGuardada = (): { activa: boolean; expiry: string | null } => {
  if (!getStoredSessionStatus()) return { activa: false, expiry: null };
  const expiry = getStoredSessionExpiry();
  const vence = expiry ? Date.parse(expiry) : NaN;
  if (Number.isNaN(vence) || Date.now() > vence) {
    localStorage.setItem('isClassroomSessionActive', 'false');
    localStorage.removeItem('classroomSessionExpiry');
    return { activa: false, expiry: null };
  }
  return { activa: true, expiry };
};

const sesionAulaInicial = leerSesionAulaGuardada();

const CLAVE_SESION_AULA = 'sesionAula';

const leerSesionAulaDelServidor = (): SesionAulaLocal | null => {
  if (!sesionAulaInicial.activa) return null;
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SESION_AULA) ?? 'null') as Partial<SesionAulaLocal> | null;
    return s?.id && s.expiraAt && Array.isArray(s.agenda) && s.agenda.length === 2 ? (s as SesionAulaLocal) : null;
  } catch {
    return null;
  }
};

const guardarSesionAulaDelServidor = (sesion: SesionAulaLocal | null) => {
  try {
    if (sesion) localStorage.setItem(CLAVE_SESION_AULA, JSON.stringify(sesion));
    else localStorage.removeItem(CLAVE_SESION_AULA);
  } catch {
    // Sin almacenamiento: la clase vale solo mientras la página siga abierta.
  }
};

export const useAuthStore = create<AuthState>()((set, get) => ({
  activeStudentId: null,
  alumnoToken: null,
  ingresoId: null,
  sesionAula: leerSesionAulaDelServidor(),
  lugarAlSalir: null,
  retomandoAlumno: false,
  supervision: false,
  role: null,
  sessionType: null,
  user: null,
  retomandoSesion: false,
  isClassroomSessionActive: sesionAulaInicial.activa,
  classroomSessionExpiry: sesionAulaInicial.expiry,
  isSessionExpiredModalOpen: false,
  setActiveStudentId: (studentId) => set({ activeStudentId: studentId }),
  iniciarSupervision: (alumnoId) => set({ activeStudentId: alumnoId, supervision: true, sessionType: 'aula' }),
  terminarSupervision: () => set({ activeStudentId: null, supervision: false, sessionType: null }),
  setRole: (role) => set({ role }),
  setSessionType: (type) => set({ sessionType: type }),
  activarSesionAula: (horas = 1.5) => {
    const expiry = new Date(Date.now() + horas * 60 * 60 * 1000).toISOString();
    localStorage.setItem('isClassroomSessionActive', 'true');
    localStorage.setItem('classroomSessionExpiry', expiry);
    window.dispatchEvent(new Event('storage'));
    guardarSesionAulaDelServidor(null);
    set({
      isClassroomSessionActive: true,
      classroomSessionExpiry: expiry,
      sesionAula: null,
    });
  },
  activarSesionAulaDelServidor: (sesion) => {
    localStorage.setItem('isClassroomSessionActive', 'true');
    localStorage.setItem('classroomSessionExpiry', sesion.expiraAt);
    guardarSesionAulaDelServidor(sesion);
    window.dispatchEvent(new Event('storage'));
    set({ isClassroomSessionActive: true, classroomSessionExpiry: sesion.expiraAt, sesionAula: sesion });
  },
  desactivarSesionAula: () => {
    localStorage.setItem('isClassroomSessionActive', 'false');
    localStorage.removeItem('classroomSessionExpiry');
    guardarSesionAulaDelServidor(null);
    window.dispatchEvent(new Event('storage'));
    set({
      isClassroomSessionActive: false,
      classroomSessionExpiry: null,
      sesionAula: null,
    });
  },
  entrarAlumno: (entrada, sesionAula = null) => {
    guardarSesionAlumno({ token: entrada.token, ingresoId: entrada.ingresoId, estudianteId: entrada.estudianteId, lugar: entrada.lugar });
    set((s) => ({
      activeStudentId: entrada.estudianteId,
      alumnoToken: entrada.token,
      ingresoId: entrada.ingresoId,
      supervision: false,
      // Si en este computador ya ingresó una docente, su rol no se pisa: el niño solo usa las pantallas del alumno.
      role: s.user ? s.role : 'estudiante',
      sessionType: entrada.lugar,
      lugarAlSalir: null,
      retomandoAlumno: false,
      ...(sesionAula ? { sesionAula } : {}),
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
      lugarAlSalir: s.sessionType,
      retomandoAlumno: false,
    }));
  },
  checkClassroomStatus: () => {
    const activa = getStoredSessionStatus();
    set({ isClassroomSessionActive: activa, classroomSessionExpiry: activa ? getStoredSessionExpiry() : null });
  },
  checkSessionTimeout: () => {
    const { classroomSessionExpiry, isClassroomSessionActive, desactivarSesionAula } = get();
    if (isClassroomSessionActive && classroomSessionExpiry) {
      if (Date.now() > Date.parse(classroomSessionExpiry)) {
        desactivarSesionAula();
        // Al vencer el tiempo (no al cerrarla la docente) sale el aviso «Sesión de Aula Finalizada».
        set({ isSessionExpiredModalOpen: true });
      }
    }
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
  openSessionExpiredModal: () => set({ isSessionExpiredModalOpen: true }),
  closeSessionExpiredModal: () => set({ isSessionExpiredModalOpen: false }),
}));

// Si el servidor dice que el token del niño ya no vale, se cierra su sesión: las guardas lo llevan al inicio o al mosaico del aula.
alVencerLaSesionDelAlumno(() => {
  if (useAuthStore.getState().alumnoToken) {
    // El niño no lee: se le dice con voz por qué volvió a la entrada.
    decir('Vuelve a entrar con tu código.');
    useAuthStore.getState().cerrarSesionAlumno();
  }
});
