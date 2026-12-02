import { borrarDibujo, dibujos, guardarDibujo, leerSesionAlumno, type DibujoDelServidor } from '@/api/alumno';
import { db } from '@/db/db';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { ulid } from '@/sync/ulid';

/** Un dibujo de la galería: del servidor, o guardado aquí esperando conexión (`pendiente`). */
export interface DibujoDeGaleria extends DibujoDelServidor {
  pendiente?: boolean;
}

const tokenActual = (): string | null => leerSesionAlumno()?.token ?? useAuthStore.getState().alumnoToken;

export type ResultadoDeGuardado = 'subido' | 'pendiente' | 'error';

/**
 * Guarda el dibujo en el servidor. Si no se puede (sin red, sin sesión, 5xx), queda en la base local y se reintenta
 * con `enviarDibujosPendientes`. Un rechazo definitivo (400/413/422) no se reintenta: devuelve 'error'.
 */
export async function guardarDibujoDelNino(alumnoId: string, imagen: string): Promise<ResultadoDeGuardado> {
  const id = ulid();
  const token = tokenActual();
  const r = await guardarDibujo(id, imagen, token);
  if (r.ok) return 'subido';
  if (r.definitivo) return 'error';
  try {
    await db.dibujosPendientes.add({ id, alumnoId, imagen, creado: new Date().toISOString(), token: token ?? '' });
  } catch {
    return 'error';
  }
  return 'pendiente';
}

let enCurso: Promise<number> | null = null;

/** Reintenta los dibujos guardados sin conexión, del más viejo al más nuevo. Corta en el primer fallo temporal. Devuelve cuántos subió. */
export function enviarDibujosPendientes(): Promise<number> {
  enCurso ??= (async () => {
    let subidos = 0;
    try {
      const lista = await db.dibujosPendientes.orderBy('creado').toArray();
      for (const d of lista) {
        const r = await guardarDibujo(d.id, d.imagen, d.token || tokenActual());
        if (r.ok || r.definitivo) {
          if (!r.ok) console.warn('El servidor rechazó un dibujo guardado; se descarta', d.id);
          await db.dibujosPendientes.delete(d.id);
          if (r.ok) subidos += 1;
        } else break;
      }
    } catch (error) {
      console.warn('No se pudieron enviar los dibujos pendientes', error);
    }
    return subidos;
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/** Los dibujos del niño, el más nuevo primero: los pendientes de este equipo y los del servidor. `delServidor` = false si no se pudo leer. */
export async function cargarDibujos(alumnoId: string): Promise<{ dibujos: DibujoDeGaleria[]; delServidor: boolean }> {
  await enviarDibujosPendientes();
  const pendientes = (await db.dibujosPendientes.where('alumnoId').equals(alumnoId).toArray()).map<DibujoDeGaleria>((d) => ({
    id: d.id,
    creado: d.creado,
    imagen: d.imagen,
    pendiente: true,
  }));
  const r = await dibujos();
  const delServidor = r.ok;
  const ids = new Set(pendientes.map((d) => d.id));
  const todos = [...pendientes, ...(r.ok ? r.datos.filter((d) => !ids.has(d.id)) : [])];
  todos.sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
  return { dibujos: todos, delServidor };
}

/** Borra un dibujo (de la base local si aún esperaba conexión; si no, del servidor). `true` si ya no está. */
export async function borrarDibujoDelNino(d: DibujoDeGaleria): Promise<boolean> {
  if (d.pendiente) {
    await db.dibujosPendientes.delete(d.id);
    return true;
  }
  return borrarDibujo(d.id);
}
