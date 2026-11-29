import { create } from 'zustand';
import { olvidarSesionDelServidor } from '@/api/servidor';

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

export interface AuthState {
  activeStudentId: string | null;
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
  desactivarSesionAula: () => void;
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

export const useAuthStore = create<AuthState>()((set, get) => ({
  activeStudentId: null,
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
    set({
      isClassroomSessionActive: true,
      classroomSessionExpiry: expiry,
    });
  },
  desactivarSesionAula: () => {
    localStorage.setItem('isClassroomSessionActive', 'false');
    localStorage.removeItem('classroomSessionExpiry');
    window.dispatchEvent(new Event('storage'));
    set({
      isClassroomSessionActive: false,
      classroomSessionExpiry: null,
    });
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
    olvidarSesionDelServidor();
    set({
      activeStudentId: null,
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
