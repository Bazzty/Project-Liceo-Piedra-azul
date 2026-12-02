import type { CalmaDelServidor, EmocionDeCalma } from '@/api/docenteServidor';
import type { ActividadDeCalmaId, ConfigDeCalma } from '@/api/servidor';

export const ACTIVIDADES_CALMA: { id: ActividadDeCalmaId; nombre: string }[] = [
  { id: 'respirar', nombre: 'Respirar' },
  { id: 'burbujas', nombre: 'Burbujas' },
  { id: 'luciernagas', nombre: 'Luciérnagas' },
  { id: 'dibujar', nombre: 'Dibujar' },
  { id: 'sonidos', nombre: 'Sonidos suaves' },
];

const NOMBRES_ACTIVIDAD: Record<string, string> = {
  ...Object.fromEntries(ACTIVIDADES_CALMA.map((a) => [a.id, a.nombre])),
  'respirar-flor': 'Respirar con la flor',
  'respirar-globo': 'Respirar con el globo',
  'respirar-cuadrada': 'Respiración cuadrada',
};

/** Nombre amable de una actividad; si no la conoce, la deja tal cual. */
export const nombreDeActividad = (id: string): string => NOMBRES_ACTIVIDAD[id] ?? id;

export const EMOCIONES: Record<EmocionDeCalma, { nombre: string; icono: string }> = {
  enojado: { nombre: 'Enojado', icono: '😠' },
  triste: { nombre: 'Triste', icono: '😢' },
  asustado: { nombre: 'Asustado', icono: '😨' },
  cansado: { nombre: 'Cansado', icono: '😴' },
  nervioso: { nombre: 'Nervioso', icono: '😬' },
  bien: { nombre: 'Bien', icono: '🙂' },
};

const ORIGENES: Record<string, string> = {
  lectura: 'Lectura',
  actividades: 'Actividades',
  menu: 'Menú',
  tablero: 'Tablero',
};

export const nombreDeOrigen = (o: string): string => ORIGENES[o] ?? o.charAt(0).toUpperCase() + o.slice(1);

export const ANIMOS = {
  mejor: { nombre: 'Salió mejor', icono: '😊' },
  igual: { nombre: 'Salió igual', icono: '😐' },
  peor: { nombre: 'Salió peor', icono: '😟' },
} as const;

/** Lo que se manda al servidor: null = todas; si se marcan todas y no hay sugerida, también es «todas». */
export const calmaParaGuardar = (actividades: ActividadDeCalmaId[], sugerida: ActividadDeCalmaId | null): ConfigDeCalma => ({
  actividades,
  sugerida: sugerida && actividades.includes(sugerida) ? sugerida : null,
});

export const duracion = (segundos: number): string => {
  if (segundos < 60) return `${Math.max(0, Math.round(segundos))} s`;
  const m = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
};

export interface HistorialDeCalma {
  total30: number;
  momentos: CalmaDelServidor[];
  origenFrecuente: { nombre: string; veces: number } | null;
  emocionFrecuente: { emocion: EmocionDeCalma; veces: number } | null;
  /** % de los que dijeron cómo salieron que salió «mejor»; null si ninguno lo dijo. */
  porcentajeMejor: number | null;
}

const masFrecuente = <T extends string>(valores: T[]): { valor: T; veces: number } | null => {
  const cuenta = new Map<T, number>();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
  return orden[0] ? { valor: orden[0][0], veces: orden[0][1] } : null;
};

/** Momentos de los últimos 30 días (el más nuevo primero) y patrones sencillos. */
export const historialDeCalma = (calma: CalmaDelServidor[], ahora = Date.now()): HistorialDeCalma => {
  const momentos = calma
    .filter((c) => ahora - new Date(c.ocurrido_at).getTime() <= 30 * 86_400_000)
    .sort((a, b) => b.ocurrido_at.localeCompare(a.ocurrido_at));
  const origen = masFrecuente(momentos.flatMap((m) => (m.origen ? [m.origen] : [])));
  const emocion = masFrecuente(momentos.flatMap((m) => (m.emocion ? [m.emocion] : [])));
  const conAnimo = momentos.filter((m) => m.animo);
  return {
    total30: momentos.length,
    momentos,
    origenFrecuente: origen ? { nombre: nombreDeOrigen(origen.valor), veces: origen.veces } : null,
    emocionFrecuente: emocion ? { emocion: emocion.valor, veces: emocion.veces } : null,
    porcentajeMejor: conAnimo.length ? Math.round((conAnimo.filter((m) => m.animo === 'mejor').length / conAnimo.length) * 100) : null,
  };
};
