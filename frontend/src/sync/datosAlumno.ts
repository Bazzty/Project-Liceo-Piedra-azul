import { progresos, reconocimientos, tablero, tareas, yo, type ProgresoDelServidor } from '@/api/alumno';
import { sincronizarCuentosPublicados } from '@/api/cuentosServidor';
import { db } from '@/db/db';
import { aplicarPreferencias, guardarEstudianteLocal } from '@/features/acceso/sesionAlumno';
import { enviarPendientes } from '@/sync/colaAlumno';
import { aTablerosLocales } from '@/sync/tableroDelServidor';
import { useReconocimientosDelServidor } from '@/sync/reconocimientosDelServidor';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';
import { useAuthStore } from '@/shared/store/useAuthStore';

const ENTRE_REFRESCOS_MS = 15_000;
const ENTRE_CUENTOS_MS = 5 * 60_000;

/**
 * Une el progreso del servidor con el de este navegador: un cuento queda completado si lo está en cualquiera de los dos
 * (nunca se «descompleta»), y se conserva la página más avanzada y el acceso más reciente.
 */
export async function fusionarProgresos(alumnoId: string, delServidor: ProgresoDelServidor[]): Promise<void> {
  await db.transaction('rw', db.progresos, async () => {
    const locales = await db.progresos.where('alumnoId').equals(alumnoId).toArray();
    for (const p of delServidor) {
      const mios = locales.filter((l) => l.cuentoId === p.cuento);
      if (mios.length === 0) {
        await db.progresos.add({
          alumnoId,
          cuentoId: p.cuento,
          completado: p.completado,
          ...(p.pagina_actual ? { paginaActual: p.pagina_actual } : {}),
          fechaUltimoAcceso: p.ultimo_acceso_at,
        });
        continue;
      }
      const ultimo = mios.reduce((a, b) => (a.fechaUltimoAcceso >= b.fechaUltimoAcceso ? a : b));
      const completado = p.completado || mios.some((l) => l.completado);
      const pagina = Math.max(p.pagina_actual ?? 0, ...mios.map((l) => l.paginaActual ?? 0));
      const fecha = p.ultimo_acceso_at > ultimo.fechaUltimoAcceso ? p.ultimo_acceso_at : ultimo.fechaUltimoAcceso;
      if (completado !== ultimo.completado || (pagina > 0 && pagina !== ultimo.paginaActual) || fecha !== ultimo.fechaUltimoAcceso) {
        await db.progresos.update(ultimo.id as string, { completado, ...(pagina > 0 ? { paginaActual: pagina } : {}), fechaUltimoAcceso: fecha });
      }
    }
  });
}

/** Guarda el tablero del servidor como el del niño; los dibujos que este navegador no conozca se agregan. */
export async function guardarTableroDelServidor(alumnoId: string, arbol: Parameters<typeof aTablerosLocales>[0]): Promise<void> {
  const { tableros, pictogramas } = aTablerosLocales(arbol, alumnoId);
  await db.transaction('rw', db.tableros, db.pictogramas, async () => {
    const conocidos = await db.pictogramas.bulkGet(pictogramas.map((p) => p.id as string));
    const faltan = pictogramas.filter((_, i) => !conocidos[i]);
    if (faltan.length > 0) await db.pictogramas.bulkPut(faltan);
    await db.tableros.where('alumnoId').equals(alumnoId).delete();
    await db.tableros.bulkPut(tableros);
  });
}

const ultimoRefresco = new Map<string, number>();
let ultimosCuentos = Date.now(); // main.tsx ya los trae al arrancar

/** Trae los cuentos publicados, pero no más de una vez cada 5 minutos. */
export async function refrescarCuentosSiHaceFalta(ahora = Date.now()): Promise<void> {
  if (ahora - ultimosCuentos < ENTRE_CUENTOS_MS) return;
  ultimosCuentos = ahora;
  await sincronizarCuentosPublicados();
}

/** Un refresco por niño: si no, el que sigue en vuelo de un niño le quita sus datos y su color al siguiente. */
const enCurso = new Map<string, Promise<void>>();

/**
 * Trae del servidor lo del niño que está usando la tablet: progreso, tareas, monedas extra de su profesora y tablero; y, como mucho cada 5 minutos,
 * los cuentos publicados. Antes manda lo pendiente, para que las tareas y estrellas ya reflejen lo último que hizo.
 * Sin conexión no cambia nada: la app sigue con lo último que guardó. Sin `forzar`, no repite antes de 15 segundos.
 */
export function refrescarDatosDelAlumno(forzar = false, ahora = Date.now()): Promise<void> {
  const { alumnoToken, activeStudentId, supervision } = useAuthStore.getState();
  if (!alumnoToken || !activeStudentId || supervision) return Promise.resolve();
  const alumnoId = activeStudentId;
  const enMarcha = enCurso.get(alumnoId);
  if (enMarcha) return enMarcha;
  if (!forzar && ahora - (ultimoRefresco.get(alumnoId) ?? 0) < ENTRE_REFRESCOS_MS) return Promise.resolve();
  ultimoRefresco.set(alumnoId, ahora);

  const promesa = (async () => {
    await enviarPendientes();
    const [prog, tar, tab, quien, rec] = await Promise.all([progresos(), tareas(), tablero(), yo(), reconocimientos()]);
    if (useAuthStore.getState().activeStudentId !== alumnoId) return; // mientras tanto salió o entró otro niño
    // Color, voz y apoyos: si la docente los cambió durante la sesión, llegan sin volver a entrar.
    if (quien.ok && quien.datos.estudiante.id === alumnoId) {
      await guardarEstudianteLocal(quien.datos.estudiante);
      await aplicarPreferencias(quien.datos.estudiante);
    }
    if (prog.ok) await fusionarProgresos(alumnoId, prog.datos);
    if (tar.ok) useTareasDelServidor.getState().guardar(alumnoId, tar.datos);
    if (rec.ok) useReconocimientosDelServidor.getState().guardar(alumnoId, rec.datos);
    if (tab.ok) await guardarTableroDelServidor(alumnoId, tab.datos);
    await refrescarCuentosSiHaceFalta(ahora);
  })()
    .catch((error) => console.warn('No se pudieron traer los datos del niño:', error))
    .finally(() => {
      enCurso.delete(alumnoId);
    });
  enCurso.set(alumnoId, promesa);
  return promesa;
}

/** Al volver la pestaña a primer plano se refrescan los cuentos (cada 5 min como máximo) y los datos del niño (cada 15 s como máximo). */
export function iniciarRefrescoDeDatos(): () => void {
  const alVolver = () => {
    if (document.visibilityState !== 'visible') return;
    void refrescarCuentosSiHaceFalta();
    void refrescarDatosDelAlumno();
  };
  document.addEventListener('visibilitychange', alVolver);
  return () => document.removeEventListener('visibilitychange', alVolver);
}
