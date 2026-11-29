/**
 * Bloqueo temporal del ingreso con código. Se guarda en localStorage para que
 * recargar la página no reinicie los intentos ni la pausa.
 */
const CLAVE = 'acceso.bloqueo';

export const MAX_INTENTOS = 5;
export const SEGUNDOS_BLOQUEO = 30;

export interface EstadoBloqueo {
  intentos: number;
  /** Epoch en milisegundos hasta el que dura la pausa, o null si no hay. */
  bloqueadoHasta: number | null;
}

const VACIO: EstadoBloqueo = { intentos: 0, bloqueadoHasta: null };

/** Lee el estado guardado; si no hay, no se puede leer o está corrupto, parte de cero. */
export const leerBloqueo = (): EstadoBloqueo => {
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (!crudo) return { ...VACIO };
    const dato = JSON.parse(crudo) as Partial<EstadoBloqueo> | null;
    const intentos = Number(dato?.intentos);
    const hasta = Number(dato?.bloqueadoHasta);
    return {
      intentos: Number.isFinite(intentos) && intentos > 0 ? Math.floor(intentos) : 0,
      bloqueadoHasta: dato?.bloqueadoHasta != null && Number.isFinite(hasta) ? hasta : null,
    };
  } catch {
    return { ...VACIO };
  }
};

const guardar = (estado: EstadoBloqueo): void => {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
  } catch {
    // Sin almacenamiento disponible: el bloqueo vale solo mientras la página siga abierta.
  }
};

/** Anota un código incorrecto; al llegar al máximo inicia la pausa. */
export const registrarFallo = (ahora: number = Date.now()): EstadoBloqueo => {
  const intentos = leerBloqueo().intentos + 1;
  const estado: EstadoBloqueo =
    intentos >= MAX_INTENTOS
      ? { intentos, bloqueadoHasta: ahora + SEGUNDOS_BLOQUEO * 1000 }
      : { intentos, bloqueadoHasta: null };
  guardar(estado);
  return estado;
};

/** Borra los intentos (al acertar o al terminar la pausa). */
export const reiniciarBloqueo = (): void => {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento disponible: no hay nada que borrar.
  }
};

export const estaBloqueado = (ahora: number = Date.now()): boolean => segundosRestantes(ahora) > 0;

/** Segundos que faltan para poder intentar de nuevo (0 si no hay pausa). */
export const segundosRestantes = (ahora: number = Date.now()): number => {
  const { bloqueadoHasta } = leerBloqueo();
  return bloqueadoHasta ? Math.max(0, Math.ceil((bloqueadoHasta - ahora) / 1000)) : 0;
};
