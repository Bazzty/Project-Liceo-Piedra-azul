import {
  leerSesionAlumno,
  salir,
  yo,
  type EstudianteAlumno,
  type IngresoDelAlumno,
  type LugarDeIngreso,
  type SesionAulaServidor,
} from '@/api/alumno';
import { db } from '@/db/db';
import type { Alumno, ApoyoId, VozId } from '@/types';
import { THEMES_CONFIG } from '@/shared/config/themes';
import { VOZ_POR_DEFECTO } from '@/shared/config/voces';
import { useAuthStore, type SesionAulaLocal } from '@/shared/store/useAuthStore';
import { usePlayerStore } from '@/shared/store/usePlayerStore';
import { useThemeStore, type ThemeId } from '@/shared/store/useThemeStore';
import { enviarPendientes } from '@/sync/colaAlumno';
import { refrescarDatosDelAlumno } from '@/sync/datosAlumno';

/** La sesión de aula del servidor, en la forma que guarda el store de este computador. */
export const aSesionAulaLocal = (s: SesionAulaServidor): SesionAulaLocal => ({
  id: s.id,
  expiraAt: s.expira_at,
  agenda: [s.agenda_primero, s.agenda_despues],
});

/**
 * Deja al niño en la base local con lo que mandó el servidor (nombre, inicial, color, personaje, voz y apoyos), para que
 * las pantallas que ya leen de Dexie lo encuentren. Los apoyos llegan como banderas: sin motivos ni nota.
 */
export async function guardarEstudianteLocal(e: EstudianteAlumno): Promise<void> {
  const apoyos: NonNullable<Alumno['apoyos']> = {};
  for (const [id, activo] of Object.entries(e.apoyos ?? {})) if (activo) apoyos[id as ApoyoId] = { activo: true };
  const cambios = {
    nombre: e.nombre,
    apellido: e.inicial_apellido ?? '',
    temaId: e.tema_visual,
    personajeId: e.personaje ?? 'oso',
    vozId: (e.voz ?? undefined) as VozId | undefined,
    apoyos,
  };
  const existente = await db.alumnos.get(e.id);
  if (existente) await db.alumnos.update(e.id, cambios);
  else await db.alumnos.add({ id: e.id, ...cambios, fechaCreacion: new Date().toISOString() });
}

/** El color y la voz del niño: los que dejó la docente, o los de siempre si no hay. */
export async function aplicarPreferencias(e: EstudianteAlumno): Promise<void> {
  if (THEMES_CONFIG.some((t) => t.id === e.tema_visual)) useThemeStore.getState().setTheme(e.tema_visual as ThemeId);
  const local = await db.alumnos.get(e.id);
  // Un vozId antiguo (p. ej. la voz clonada, ya retirada) cae a la voz por defecto
  usePlayerStore.getState().setSelectedVoice(local?.vozId ?? VOZ_POR_DEFECTO);
}

/**
 * El servidor ya reconoció al niño (con su código o desde el mosaico del aula): queda como alumno activo,
 * se trae lo suyo (progreso, tareas, tablero) y se le pone su color. Con `sesionAula` el computador refleja la clase.
 */
export async function entrarComoAlumno(ingreso: IngresoDelAlumno, lugar: LugarDeIngreso, sesionAula?: SesionAulaServidor | null): Promise<void> {
  await guardarEstudianteLocal(ingreso.estudiante);
  await aplicarPreferencias(ingreso.estudiante);
  useAuthStore.getState().entrarAlumno(
    { token: ingreso.token, ingresoId: ingreso.ingresoId, estudianteId: ingreso.estudiante.id, lugar },
    sesionAula ? aSesionAulaLocal(sesionAula) : null,
  );
  void refrescarDatosDelAlumno(true);
}

/**
 * El niño sale: la pantalla vuelve de inmediato, sin esperar al servidor. En segundo plano se manda lo que quedaba
 * pendiente y luego se cierra su ingreso (sin conexión no se insiste: su token vence solo).
 */
export function terminarSesionDelAlumno(): void {
  const token = useAuthStore.getState().alumnoToken ?? leerSesionAlumno()?.token ?? null;
  useAuthStore.getState().cerrarSesionAlumno();
  if (token) void enviarPendientes().finally(() => void salir(token));
}

/**
 * Al recargar la tablet con el token de un niño guardado, lo retoma sin pedir el código otra vez.
 * Sin conexión se queda con lo que hay en este navegador; si el servidor ya no reconoce el token, se olvida.
 */
export async function retomarSesionAlumno(): Promise<void> {
  const guardada = leerSesionAlumno();
  if (!guardada || useAuthStore.getState().activeStudentId) return;
  useAuthStore.setState({ retomandoAlumno: true });
  const r = await yo();
  // Si mientras tanto alguien entró o salió, esa decisión manda.
  if (!useAuthStore.getState().retomandoAlumno) return;
  if (!r.ok && r.sinSesion) {
    useAuthStore.setState({ retomandoAlumno: false });
    return; // el 401 ya borró la sesión guardada
  }
  if (r.ok) {
    await guardarEstudianteLocal(r.datos.estudiante);
    await aplicarPreferencias(r.datos.estudiante);
  }
  const lugar: LugarDeIngreso = r.ok ? (['aula', 'liceo'].includes(r.datos.lugar) ? 'aula' : 'casa') : guardada.lugar;
  useAuthStore.getState().entrarAlumno(
    {
      token: guardada.token,
      ingresoId: r.ok ? String(r.datos.ingreso_id) : guardada.ingresoId,
      estudianteId: guardada.estudianteId,
      lugar,
    },
    r.ok && r.datos.sesion_aula ? aSesionAulaLocal(r.datos.sesion_aula) : null,
  );
  void refrescarDatosDelAlumno(true);
}
