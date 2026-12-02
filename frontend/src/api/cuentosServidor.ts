import { db } from '@/db/db';
import type { Cuento, CuentoPagina, Nivel } from '@/types';
import {
  aprobarCuento,
  borrarCuentoEnServidor,
  crearCuentoEnServidor,
  devolverCuento,
  editarCuentoEnServidor,
  enviarCuentoARevision,
  listarCuentosDelServidor,
  listarCuentosPublicados,
  reabrirEdicionCuento,
  type CuentoDelServidor,
  type DatosDeCuentoParaServidor,
} from './servidor';

/**
 * Los cuentos que crean las docentes viven en el servidor. El resto de la app los lee de IndexedDB (igual que los
 * cuentos incluidos en la app), así que aquí se copian al navegador, marcados con `origen: 'servidor'`.
 *
 * Regla de oro: la sincronización solo puede borrar copias con `origen === 'servidor'`. Los cuentos sin origen
 * (incluidos en la app) y los de origen 'app' o 'local' (actividades de la docente) nunca se tocan.
 */

/**
 * Cuento que solo vive en este navegador: las actividades locales y los creados antes de que los cuentos
 * pasaran al servidor (sin origen y sin publicar). Los de la app son los sembrados, siempre publicados.
 */
export const esCuentoLocal = (c: Pick<Cuento, 'origen' | 'estado'>) => c.origen === 'local' || (!c.origen && c.estado !== 'publicado');

/**
 * Cuento o actividad creado en este navegador antes de que todo pasara al servidor: nadie más lo ve y se puede subir.
 * Son los sin origen y sin publicar, y las actividades propias de antes (`origen: 'local'`).
 */
export const esCuentoPorSubir = (c: Pick<Cuento, 'origen' | 'estado'>) => esCuentoLocal(c);

/** 'actividad' o 'cuento'. Las actividades propias de antes (`origen: 'local'`) son actividades aunque no traigan el tipo. */
export const tipoDe = (c: Pick<Cuento, 'origen' | 'tipo'>): 'cuento' | 'actividad' => c.tipo ?? (c.origen === 'local' ? 'actividad' : 'cuento');

/** Pasa un cuento del servidor al formato local. Devuelve null si se omite (archivado o de un nivel que no existe aquí). */
export function aCuentoLocal(c: CuentoDelServidor, niveles: Nivel[]): Cuento | null {
  if (c.estado === 'archivado') return null;
  const nivel = niveles.find((n) => n.codigo === c.nivel_codigo);
  if (!nivel) {
    console.warn(`Se omitió el cuento «${c.titulo}»: el nivel ${c.nivel_codigo} no existe en este navegador.`);
    return null;
  }
  return {
    // Los cuentos incluidos en la app conservan su id: la copia del servidor reemplaza al sembrado en vez de duplicarlo.
    id: c.clave_app ?? c.id,
    nivelId: nivel.id,
    titulo: c.titulo,
    descripcion: c.descripcion ?? '',
    portadaUrl: c.contenido.portadaUrl,
    paginas: c.contenido.paginas,
    estado: c.estado,
    orden: c.orden ?? undefined,
    comentarioRevision: c.comentario_revision ?? undefined,
    fechaCreacion: c.creado,
    fechaCambio: c.actualizado,
    origen: 'servidor',
    autor: c.autor ?? undefined,
    tipo: c.tipo,
    temas: c.temas ?? [],
  };
}

/**
 * Deja los cuentos recibidos en el navegador. Con `quitarQueNoEstan` también borra las copias del servidor que ya
 * no llegaron: 'todos' (el panel ve todo lo que le corresponde) o 'publicados' (la tablet del niño solo recibe
 * publicados, así que no toca borradores ni cuentos en revisión que haya copiado el panel).
 */
export async function copiarCuentos(lista: CuentoDelServidor[], quitarQueNoEstan: 'todos' | 'publicados' | false): Promise<void> {
  await db.transaction('rw', db.cuentos, db.niveles, async () => {
    const niveles = await db.niveles.toArray();
    const llegaron = new Set<string>();
    for (const c of lista) {
      llegaron.add(c.clave_app ?? c.id);
      const local = aCuentoLocal(c, niveles);
      if (local) await db.cuentos.put(local);
    }
    if (!quitarQueNoEstan) return;
    const sobran = (await db.cuentos.toArray())
      .filter((c) => c.origen === 'servidor' && !!c.id && !llegaron.has(c.id))
      .filter((c) => quitarQueNoEstan === 'todos' || c.estado === 'publicado')
      .map((c) => c.id as string);
    if (sobran.length > 0) await db.cuentos.bulkDelete(sobran);
  });
}

/** Panel: trae lo que esta cuenta puede ver y lo deja igual en este navegador. */
export async function sincronizarCuentos(): Promise<void> {
  await copiarCuentos(await listarCuentosDelServidor(), 'todos');
}

let ultimaSincronizacion = 0;
let enCurso: Promise<void> | null = null;

/**
 * Para el marco del panel: sincroniza al abrirlo, pero no más de una vez cada 30 s y con una sola petición a la vez.
 * Sin conexión no hace nada (solo avisa en la consola): se sigue con lo que ya hay en el navegador.
 */
export function sincronizarCuentosSiHaceFalta(ahora = Date.now()): Promise<void> {
  if (enCurso) return enCurso;
  if (ahora - ultimaSincronizacion < 30_000) return Promise.resolve();
  enCurso = sincronizarCuentos()
    .then(() => {
      ultimaSincronizacion = Date.now();
    })
    .catch((error: unknown) => {
      console.warn('No se pudo traer la lista de cuentos del servidor:', error);
    })
    .finally(() => {
      enCurso = null;
    });
  return enCurso;
}

/** App del niño: sin sesión, trae solo los cuentos publicados. Sin conexión se sigue con lo guardado. */
export async function sincronizarCuentosPublicados(): Promise<void> {
  try {
    await copiarCuentos(await listarCuentosPublicados(), 'publicados');
  } catch (error) {
    console.warn('No se pudieron traer los cuentos publicados del servidor:', error);
  }
}

// --- Acciones de la docente: primero el servidor, y luego la copia local con lo que él respondió ---

export interface DatosDeCuento {
  nivelId: string;
  titulo: string;
  descripcion: string;
  paginas: CuentoPagina[];
  portadaUrl?: string;
  orden?: number;
  /** Sin valor, el servidor lo deja como cuento (o conserva el que ya tenía). */
  tipo?: 'cuento' | 'actividad';
  /** Ids de los temas (de 0 a 3). Sin valor, no se cambian. */
  temaIds?: string[];
}

async function dejarEnElNavegador(c: CuentoDelServidor): Promise<Cuento> {
  const local = aCuentoLocal(c, await db.niveles.toArray());
  if (!local) throw new Error('El servidor devolvió un cuento que este navegador no puede mostrar.');
  await db.cuentos.put(local);
  return local;
}

/** Crea el cuento en el servidor (nace en borrador) o, con `id`, guarda los cambios de un borrador. */
export async function guardarCuento(datos: DatosDeCuento, id?: string): Promise<Cuento> {
  const nivel = await db.niveles.get(datos.nivelId);
  if (!nivel) throw new Error('El nivel elegido no existe.');
  const cuerpo: DatosDeCuentoParaServidor = {
    nivel_codigo: nivel.codigo,
    titulo: datos.titulo,
    descripcion: datos.descripcion,
    ...(datos.orden !== undefined ? { orden: datos.orden } : {}),
    ...(datos.tipo ? { tipo: datos.tipo } : {}),
    ...(datos.temaIds ? { temas: datos.temaIds } : {}),
    contenido: { paginas: datos.paginas, ...(datos.portadaUrl ? { portadaUrl: datos.portadaUrl } : {}) },
  };
  const guardado = id ? await editarCuentoEnServidor(id, cuerpo) : await crearCuentoEnServidor(cuerpo);
  return dejarEnElNavegador(guardado);
}

export const enviarCuento = async (id: string): Promise<Cuento> => dejarEnElNavegador(await enviarCuentoARevision(id));

export const aprobar = async (id: string): Promise<Cuento> => dejarEnElNavegador(await aprobarCuento(id));

export const devolver = async (id: string, observacion: string): Promise<Cuento> =>
  dejarEnElNavegador(await devolverCuento(id, observacion));

export const reabrirEdicion = async (id: string): Promise<Cuento> => dejarEnElNavegador(await reabrirEdicionCuento(id));

/** Borra un borrador en el servidor y su copia en este navegador. */
export async function borrarCuento(id: string): Promise<void> {
  await borrarCuentoEnServidor(id);
  await db.cuentos.delete(id);
}

/**
 * Borra la copia de este navegador de un cuento que ya se guardó en el servidor, para no verlo duplicado.
 * Nunca toca una copia del servidor: la regla de oro de la sincronización.
 */
export async function descartarCopiaLocal(id: string): Promise<void> {
  const copia = await db.cuentos.get(id);
  if (copia && copia.origen !== 'servidor') await db.cuentos.delete(id);
}

/**
 * Borra la copia local de un cuento que se subió y pasa todo lo que lo mencionaba (progresos, registros y lo pendiente
 * de enviar, cuyo campo `cuento` lleva el id) al id nuevo del servidor, para que el avance de los niños no quede huérfano.
 * Todo en una sola transacción: o se pasa todo o nada.
 */
export async function reasignarCuento(idViejo: string, idNuevo: string): Promise<void> {
  if (idViejo === idNuevo) return;
  await db.transaction('rw', [db.cuentos, db.progresos, db.registros, db.pendientes], async () => {
    await db.cuentos.delete(idViejo);
    await db.progresos.where('cuentoId').equals(idViejo).modify({ cuentoId: idNuevo });
    await db.registros.filter((r) => r.cuentoId === idViejo).modify({ cuentoId: idNuevo });
    await db.pendientes.toCollection().modify((p) => {
      if (p.payload.cuento === idViejo) p.payload = { ...p.payload, cuento: idNuevo };
    });
  });
}

export type ResultadoDeSubida = { cuento: Cuento; aviso?: string };

/**
 * Sube al servidor un cuento o actividad que solo existía en este navegador. Queda a nombre de quien lo sube y siempre
 * entra como borrador; si estaba en revisión, se vuelve a enviar (una actividad ya «publicada» solo aquí no: la docente la envía). La copia vieja se borra en cuanto el servidor tiene la nueva, para no duplicarlo.
 * Si el envío a revisión falla, el cuento ya quedó en el servidor como borrador y se avisa.
 */
export async function subirCuentoLocal(c: Cuento): Promise<ResultadoDeSubida> {
  if (!c.id || !esCuentoPorSubir(c)) throw new Error('Este cuento no se puede subir.');
  const subido = await guardarCuento({
    nivelId: c.nivelId,
    titulo: c.titulo,
    descripcion: c.descripcion ?? '',
    paginas: c.paginas,
    portadaUrl: c.portadaUrl,
    orden: c.orden,
    // Las actividades propias de antes suben como actividades; un cuento publicado solo en este navegador sube como borrador.
    tipo: tipoDe(c),
  });
  if (subido.id) await reasignarCuento(c.id, subido.id);
  else await db.cuentos.delete(c.id);
  if (c.estado !== 'en_revision' || !subido.id) return { cuento: subido };
  try {
    return { cuento: await enviarCuento(subido.id) };
  } catch {
    return { cuento: subido, aviso: `«${c.titulo}» se subió como borrador, pero no se pudo enviar a revisión. Envíalo de nuevo desde su ficha.` };
  }
}
