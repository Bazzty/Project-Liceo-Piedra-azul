import { borrarDibujo, DIBUJOS_POR_PAGINA, dibujos, guardarDibujo, leerSesionAlumno, type DibujoDelServidor } from '@/api/alumno';
import { db } from '@/db/db';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { ulid } from '@/sync/ulid';

/** Un dibujo de la galería: del servidor, o guardado aquí esperando conexión (`pendiente`). */
export interface DibujoDeGaleria extends DibujoDelServidor {
  pendiente?: boolean;
}

/** Token de la sesión abierta, solo si es la de ese niño: un dibujo nunca se sube con la sesión de otro. */
const tokenDe = (alumnoId: string): string | null => {
  const guardada = leerSesionAlumno();
  if (guardada) return guardada.estudianteId === alumnoId ? guardada.token : null;
  const { activeStudentId, alumnoToken } = useAuthStore.getState();
  return activeStudentId === alumnoId ? alumnoToken : null;
};

/** Días tras los cuales un dibujo cuyo token ya no sirve se descarta. */
const DIAS_DE_GRACIA = 14;

export type ResultadoDeGuardado = 'subido' | 'pendiente' | 'error';

/**
 * Guarda el dibujo en el servidor. Si no se puede (sin red, sin sesión, 5xx), queda en la base local y se reintenta
 * con `enviarDibujosPendientes`. Un rechazo definitivo (400/413/422) no se reintenta: devuelve 'error'.
 */
export async function guardarDibujoDelNino(alumnoId: string, imagen: string): Promise<ResultadoDeGuardado> {
  const id = ulid();
  const token = tokenDe(alumnoId);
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
      const sinSesion = new Set<string>();
      for (const d of lista) {
        const token = d.token || tokenDe(d.alumnoId);
        const caducado = Date.now() - new Date(d.creado).getTime() > DIAS_DE_GRACIA * 86_400_000;
        // Sin token propio (o con uno que ya falló) este dibujo espera; no frena a los de otros niños
        if (!token || sinSesion.has(token)) {
          if (caducado) await db.dibujosPendientes.delete(d.id);
          continue;
        }
        const r = await guardarDibujo(d.id, d.imagen, token);
        if (!r.ok && r.sinSesion) {
          sinSesion.add(token);
          if (caducado) await db.dibujosPendientes.delete(d.id);
          continue;
        }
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

/**
 * Una página de los dibujos del niño, el más nuevo primero. La primera (sin `antes`) suma los pendientes de este equipo;
 * las siguientes traen solo del servidor, desde el dibujo `antes`. `delServidor` = false si no se pudo leer;
 * `hayMas` = el servidor mandó una página llena y puede haber más.
 */
export async function cargarDibujos(
  alumnoId: string,
  antes?: string,
): Promise<{ dibujos: DibujoDeGaleria[]; delServidor: boolean; hayMas: boolean }> {
  const pendientes: DibujoDeGaleria[] = [];
  if (!antes) {
    await enviarDibujosPendientes();
    for (const d of await db.dibujosPendientes.where('alumnoId').equals(alumnoId).toArray()) {
      pendientes.push({ id: d.id, creado: d.creado, imagen: d.imagen, pendiente: true });
    }
  }
  const r = await dibujos(antes);
  const delServidor = r.ok;
  const ids = new Set(pendientes.map((d) => d.id));
  const todos = [...pendientes, ...(r.ok ? r.datos.filter((d) => !ids.has(d.id)) : [])];
  todos.sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
  return { dibujos: todos, delServidor, hayMas: r.ok && r.datos.length >= DIBUJOS_POR_PAGINA };
}

/** Borra un dibujo (de la base local si aún esperaba conexión; si no, del servidor). `true` si ya no está. */
export async function borrarDibujoDelNino(d: DibujoDeGaleria): Promise<boolean> {
  if (d.pendiente) {
    await db.dibujosPendientes.delete(d.id);
    return true;
  }
  return borrarDibujo(d.id);
}
