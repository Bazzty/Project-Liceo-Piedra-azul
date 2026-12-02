import { enviarRegistros, leerSesionAlumno, type CuerpoDeRegistros } from '@/api/alumno';
import { db, type Pendiente } from '@/db/db';

/**
 * Cola de lo que el niño hace (progreso, lecturas, juegos, calma, tablero). Primero se guarda en IndexedDB, así no se
 * pierde sin conexión, y de ahí se manda al servidor en lotes. Cada ítem guarda el token y el ingreso del niño que
 * lo hizo: se envía con el suyo aunque después entre otro niño en la misma tablet.
 */

export const LOTE_MAXIMO = 200;
const CADA_MS = 60_000;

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
  const sesion = leerSesionAlumno();
  if (!sesion || sesion.estudianteId !== item.estudianteId) return false;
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
 * Aceptados y rechazados se borran (los rechazados se avisan por consola y no se reintentan). Con error de red o 5xx
 * se conserva todo y se corta; con 401 se conserva lo de ese token y se sigue con los demás. Nunca hay dos envíos a la vez:
 * si ya hay uno en curso se devuelve ese. Resuelve con cuántos ítems salieron de la cola.
 */
export function enviarPendientes(): Promise<number> {
  if (enCurso) return enCurso;
  enCurso = vaciar().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

async function vaciar(): Promise<number> {
  let salieron = 0;
  const sinSesion = new Set<string>();
  try {
    for (;;) {
      const todos = await db.pendientes.orderBy('id').toArray();
      const siguiente = todos.find((p) => !sinSesion.has(p.token));
      if (!siguiente) return salieron;
      const lote = todos.filter((p) => p.token === siguiente.token).slice(0, LOTE_MAXIMO);

      const resultado = await enviarRegistros(siguiente.token, aCuerpo(lote));
      if (resultado.ok) {
        for (const r of resultado.respuesta.rechazados) console.warn('El servidor rechazó un registro del niño; no se reintenta:', r);
      } else if (resultado.sinSesion) {
        sinSesion.add(siguiente.token);
        continue;
      } else if (resultado.definitivo) {
        // Un solo ítem mal formado no debe llevarse al resto del lote: se prueban de a uno y solo cae el malo.
        for (const item of lote) {
          const uno = lote.length === 1 ? resultado : await enviarRegistros(item.token, aCuerpo([item]));
          if (!uno.ok && !uno.definitivo) return salieron;
          if (!uno.ok) console.warn(`El servidor no aceptó un registro del niño (estado ${uno.estado}); se descarta.`);
          else for (const r of uno.respuesta.rechazados) console.warn('El servidor rechazó un registro del niño; no se reintenta:', r);
          await db.pendientes.delete(item.id as number);
          salieron += 1;
        }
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
