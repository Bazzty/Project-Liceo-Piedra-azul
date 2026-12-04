import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { encolar, type ItemParaEncolar } from '@/sync/colaAlumno';
import { ulid } from '@/sync/ulid';
import type { Registro } from '@/types';

export const listarRegistros = () => db.registros.toArray();

export const useRegistros = () => useLiveQuery(() => listarRegistros(), []);

export const listarRegistrosDeAlumno = (alumnoId: string) => db.registros.where('alumnoId').equals(alumnoId).toArray();

/**
 * Pasa un registro local al ítem que recibe el servidor. Devuelve null si no se manda: los de tipo «sesion» y
 * «mi_cuento» se quedan solo en el navegador, y los que no traen lo que el servidor exige (cuento, página, pictogramas…)
 * tampoco se encolan: el servidor los rechazaría y no hay forma de adivinar lo que falta.
 */
export async function registroParaServidor(registro: Registro, id: string): Promise<Omit<ItemParaEncolar, 'estudianteId'> | null> {
  const ocurrido_at = registro.fecha;
  switch (registro.tipo) {
    case 'lectura': {
      // El servidor pide cuento y página: «hasta qué página leyó» (base 1). Si el registro no la trae, se usa la última del cuento.
      if (!registro.cuentoId) return null;
      const paginaHasta = registro.paginaHasta ?? (await db.cuentos.get(registro.cuentoId))?.paginas.length;
      if (!paginaHasta || paginaHasta < 1) return null;
      return { tipo: 'lectura', payload: { id, cuento: registro.cuentoId, pagina_hasta: paginaHasta, palabras_escuchadas: registro.palabrasEscuchadas ?? 0, ocurrido_at } };
    }
    case 'actividad': {
      if (!registro.cuentoId || registro.aciertos === undefined || !registro.total || registro.total < 1) return null;
      return {
        tipo: 'juego',
        payload: {
          id,
          cuento: registro.cuentoId,
          aciertos: registro.aciertos,
          total: registro.total,
          descanso: registro.descanso === true,
          ...(registro.dificiles?.length ? { dificiles: registro.dificiles.slice(0, 20) } : {}),
          ocurrido_at,
        },
      };
    }
    case 'calma': {
      if (!registro.calma) return null;
      const { animo, actividades, segundos, emocion, origen } = registro.calma;
      return {
        tipo: 'calma',
        payload: {
          id,
          ...(animo ? { animo } : {}),
          ...(emocion ? { emocion } : {}),
          ...(origen ? { origen: origen.slice(0, 40) } : {}),
          segundos: Math.min(3600, Math.max(0, Math.round(segundos))),
          ...(actividades?.length ? { actividades: [...new Set(actividades)].slice(0, 8) } : {}),
          ocurrido_at,
        },
      };
    }
    case 'tablero': {
      const pictogramas = (registro.pictogramaIds ?? []).slice(0, 30);
      if (pictogramas.length === 0) return null;
      return { tipo: 'tablero', payload: { id, pictogramas, ocurrido_at } };
    }
    default:
      return null;
  }
}

/**
 * Guarda el registro en la bitácora local y, si el niño entró con el servidor, lo encola para enviarlo.
 * Le pone un ULID como id: el mismo con que viaja al servidor, que así ignora un reenvío.
 */
export async function crearRegistro(registro: Registro) {
  const id = registro.id ?? ulid();
  const clave = await db.registros.add({ ...registro, id });
  try {
    const item = await registroParaServidor(registro, id);
    if (item) await encolar({ ...item, estudianteId: registro.alumnoId });
  } catch (error) {
    // La bitácora local ya quedó guardada: un fallo de la cola no debe romper la pantalla del niño.
    console.warn('No se pudo encolar el registro para el servidor', error);
  }
  return clave;
}

export const useRegistrosDeAlumno = (alumnoId?: string | null) =>
  useLiveQuery(async () => (alumnoId ? listarRegistrosDeAlumno(alumnoId) : []), [alumnoId]);
