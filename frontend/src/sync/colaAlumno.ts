import { enviarRegistros, leerSesionAlumno, type CuerpoDeRegistros } from '@/api/alumno';
import { db, type Pendiente } from '@/db/db';
import { useAuthStore } from '@/shared/store/useAuthStore';

/**
 * Cola de lo que el niño hace (progreso, lecturas, juegos, calma, tablero). Primero se guarda en IndexedDB, así no se
 * pierde sin conexión, y de ahí se manda al servidor en lotes. Cada ítem guarda el token y el ingreso del niño que
 * lo hizo: se envía con el suyo aunque después entre otro niño en la misma tablet.
 */

export const LOTE_MAXIMO = 200;
const CADA_MS = 60_000;
/** Un ítem que el servidor no recibe (403, 404, 5xx...) se conserva este tiempo y luego se descarta. */
export const EDAD_MAXIMA_MS = 7 * 24 * 60 * 60 * 1000;
/** Un ítem cuyo token el servidor ya no reconoce (401) se conserva este tiempo por si fue un fallo pasajero. */
export const GRACIA_SIN_SESION_MS = 24 * 60 * 60 * 1000;

/** Cómo se llama cada tipo en el cuerpo de `POST /alumno/registros`. */
const CLAVE_DE_TIPO = {
  progreso: 'progresos',
  lectura: 'lecturas',
  juego: 'juegos',
  calma: 'calma',
  tablero: 'tablero',
} as const;

export interface ItemParaEncolar {
  tipo: Pendiente['tipo'];
  /** El ítem tal como lo recibe el servidor (con su id ULID, salvo el progreso). */
  payload: Record<string, unknown>;
  /** Niño que lo hizo: solo se encola si es el de la sesión con token. */
  estudianteId: string;
}

/**
 * Guarda el ítem para enviarlo. Sin niño con token (o si el ítem es de otro niño, como en la supervisión de la docente)
 * no hace nada. Devuelve si quedó en la cola.
 */
export async function encolar(item: ItemParaEncolar): Promise<boolean> {
  // localStorage puede no estar disponible (modo privado): entonces vale la sesión que tiene el store en memoria.
  const delStore = useAuthStore.getState();
  const sesion =
    leerSesionAlumno() ??
    (delStore.alumnoToken && delStore.activeStudentId && !delStore.supervision
      ? { token: delStore.alumnoToken, ingresoId: delStore.ingresoId ?? '', estudianteId: delStore.activeStudentId }
      : null);
  if (!sesion || sesion.estudianteId !== item.estudianteId) return false;
  // Sin ingreso el servidor rechaza todo salvo el progreso («ingreso no válido»): mejor no encolarlo que perderlo después.
  if (item.tipo !== 'progreso' && !sesion.ingresoId) {
    console.warn(`No se guardó un registro «${item.tipo}» del niño para enviar: la sesión no tiene ingreso.`);
    return false;
  }
  const payload = { ...item.payload };
  // El progreso no lleva ingreso (el servidor lo guarda por niño y cuento); lo demás sí.
  if (item.tipo !== 'progreso' && sesion.ingresoId) payload.ingreso_id = sesion.ingresoId;
  await db.pendientes.add({
    tipo: item.tipo,
    payload,
    token: sesion.token,
    ingresoId: sesion.ingresoId || undefined,
    creado: new Date().toISOString(),
  });
  // Si hay conexión sale de inmediato; si no, queda para el próximo intento.
  void enviarPendientes();
  return true;
}

const aCuerpo = (items: Pendiente[]): CuerpoDeRegistros => {
  const cuerpo: Record<string, unknown[]> = {};
  for (const item of items) (cuerpo[CLAVE_DE_TIPO[item.tipo]] ??= []).push(item.payload);
  return cuerpo as CuerpoDeRegistros;
};

let enCurso: Promise<number> | null = null;

/**
 * Manda lo pendiente en lotes de hasta 200, de a un token por vez y del más antiguo al más nuevo.
 * Aceptados y rechazados se borran (los rechazados se avisan por consola y no se reintentan). Con error de red, 5xx, 403 o 404
 * se conserva todo (hasta 7 días) y se corta; con 401 se conserva un día lo de ese token y se sigue con los demás; solo un 400/422 descarta. Nunca hay dos envíos a la vez:
 * si ya hay uno en curso se devuelve ese. Resuelve con cuántos ítems salieron de la cola.
 */
export function enviarPendientes(): Promise<number> {
  if (enCurso) return enCurso;
  enCurso = vaciar().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/** Descarta lo que ya no vale la pena reintentar: muy viejo, o de un token que el servidor rechaza hace más de un día. */
async function descartarCaducados(ahora = Date.now()): Promise<void> {
  const todos = await db.pendientes.toArray();
  const caducados = todos.filter((p) => {
    const creado = Date.parse(p.creado);
    const sinSesion = p.sinSesionDesde ? Date.parse(p.sinSesionDesde) : NaN;
    return (!Number.isNaN(creado) && ahora - creado > EDAD_MAXIMA_MS) || (!Number.isNaN(sinSesion) && ahora - sinSesion > GRACIA_SIN_SESION_MS);
  });
  if (caducados.length > 0) {
    console.warn(`Se descartan ${caducados.length} registros del niño que no se pudieron enviar a tiempo.`);
    await db.pendientes.bulkDelete(caducados.map((p) => p.id as number));
  }
}

/** Un rechazo no se reintenta; el de «ingreso no válido» se destaca porque es un registro del niño que se pierde. */
function avisarRechazo(r: unknown): void {
  const motivo = typeof r === 'object' && r !== null ? (r as { motivo?: unknown }).motivo : undefined;
  if (motivo === 'ingreso no válido') console.error('Se pierde un registro del niño: el servidor no reconoce su ingreso («ingreso no válido»).', r);
  else console.warn('El servidor rechazó un registro del niño; no se reintenta:', r);
}

async function vaciar(): Promise<number> {
  let salieron = 0;
  const sinSesion = new Set<string>();
  try {
    await descartarCaducados();
    for (;;) {
      const todos = await db.pendientes.orderBy('id').toArray();
      const siguiente = todos.find((p) => !sinSesion.has(p.token));
      if (!siguiente) return salieron;
      const lote = todos.filter((p) => p.token === siguiente.token).slice(0, LOTE_MAXIMO);

      const resultado = await enviarRegistros(siguiente.token, aCuerpo(lote));
      if (resultado.ok) {
        for (const r of resultado.respuesta.rechazados) avisarRechazo(r);
      } else if (resultado.sinSesion) {
        sinSesion.add(siguiente.token);
        // Se anota desde cuándo: pasada la gracia se descartan. Los de otros niños siguen su curso.
        const ahora = new Date().toISOString();
        await db.pendientes.bulkPut(todos.filter((p) => p.token === siguiente.token && !p.sinSesionDesde).map((p) => ({ ...p, sinSesionDesde: ahora })));
        continue;
      } else if (resultado.definitivo) {
        // Un solo ítem mal formado no debe llevarse al resto del lote: se prueban de a uno y solo cae el malo.
        for (const item of lote) {
          const uno = lote.length === 1 ? resultado : await enviarRegistros(item.token, aCuerpo([item]));
          if (!uno.ok && !uno.definitivo) return salieron;
          if (!uno.ok) console.warn(`El servidor no aceptó un registro del niño (estado ${uno.estado}); se descarta.`);
          else for (const r of uno.respuesta.rechazados) avisarRechazo(r);
          await db.pendientes.delete(item.id as number);
          salieron += 1;
        }
        continue;
      } else if ([403, 404, 405].includes(resultado.estado)) {
        sinSesion.add(siguiente.token); // Ese niño no se puede enviar ahora (se conserva hasta 7 días); los demás sí.
        continue;
      } else {
        return salieron; // Sin conexión, 5xx o demasiadas peticiones: se reintenta después.
      }
      await db.pendientes.bulkDelete(lote.map((p) => p.id as number));
      salieron += lote.length;
    }
  } catch (error) {
    console.warn('No se pudieron enviar los registros pendientes:', error);
    return salieron;
  }
}

export const contarPendientes = () => db.pendientes.count();

let detener: (() => void) | null = null;

/**
 * Envía lo pendiente al iniciar, al volver la conexión, al volver a la pestaña y cada 60 segundos.
 * Se puede llamar más de una vez: solo arranca una. Devuelve la función que la detiene.
 */
export function iniciarSincronizacion(): () => void {
  if (detener) return detener;
  const intentar = () => void enviarPendientes();
  const alCambiarVisibilidad = () => {
    if (document.visibilityState === 'visible') intentar();
  };
  window.addEventListener('online', intentar);
  document.addEventListener('visibilitychange', alCambiarVisibilidad);
  const reloj = setInterval(intentar, CADA_MS);
  intentar();
  detener = () => {
    window.removeEventListener('online', intentar);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
    clearInterval(reloj);
    detener = null;
  };
  return detener;
}
