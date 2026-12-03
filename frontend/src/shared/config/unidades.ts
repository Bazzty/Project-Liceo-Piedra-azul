/** Unidades de la sección Leer: agrupan los cuentos según las consonantes que se trabajan. */
export interface Unidad {
  id: 'u1' | 'u2' | 'u3' | 'u4' | 'u5';
  nombre: string;
  consonantes: string[];
}

export type UnidadId = Unidad['id'];

export const UNIDADES: Unidad[] = [
  { id: 'u1', nombre: 'M y P', consonantes: ['m', 'p'] },
  { id: 'u2', nombre: 'L y S', consonantes: ['l', 's'] },
  { id: 'u3', nombre: 'D', consonantes: ['d'] },
  { id: 'u4', nombre: 'N', consonantes: ['n'] },
  { id: 'u5', nombre: 'T', consonantes: ['t'] },
];

/** Unidad de cada cuento sembrado (por id). Los cuentos que no están aquí no pertenecen a ninguna unidad. */
export const UNIDAD_DE_CUENTO: Record<string, UnidadId> = {
  'act-puma': 'u1',
  'cuento-mi-mama': 'u1',
  'act-mesa': 'u2',
  'act-lila': 'u2',
  'act-lima': 'u2',
  'act-lupa': 'u2',
  'act-masa': 'u2',
  'act-mula': 'u2',
  'act-pala': 'u2',
  'act-pelo': 'u2',
  'act-piso': 'u2',
  'act-sala': 'u2',
  'act-sapo': 'u2',
  'act-sopa': 'u2',
  'cuento-sapo-pepe': 'u2',
  'cuento-mimi-lana': 'u2',
  'act-dado': 'u3',
  'act-dama': 'u3',
  'act-dedo': 'u3',
  'actividad-palabras-m-l-s-p-d': 'u3',
  'act-lana': 'u4',
  'silabas-m': 'u1',
  'silabas-p': 'u1',
  'act-mama': 'u1',
  'act-papa': 'u1',
  'act-mapa': 'u1',
  'act-mimo': 'u1',
  'cuento-u1': 'u1',
  'silabas-l': 'u2',
  'silabas-s': 'u2',
  'act-oso': 'u2',
  'act-sol': 'u2',
  'act-ala': 'u2',
  'cuento-u2': 'u2',
  'silabas-d': 'u3',
  'act-dos': 'u3',
  'act-lodo': 'u3',
  'act-moda': 'u3',
  'cuento-u3': 'u3',
  'silabas-n': 'u4',
  'act-nido': 'u4',
  'act-mano': 'u4',
  'act-luna': 'u4',
  'act-mono': 'u4',
  'act-pino': 'u4',
  'cuento-u4': 'u4',
  'silabas-t': 'u5',
  'act-pato': 'u5',
  'act-moto': 'u5',
  'act-tapa': 'u5',
  'act-tela': 'u5',
  'act-tomate': 'u5',
  'act-pelota': 'u5',
  'cuento-u5': 'u5',
};

export const unidadDe = (cuentoId?: string): UnidadId | undefined => (cuentoId ? UNIDAD_DE_CUENTO[cuentoId] : undefined);

/** Posición de la unidad (u1 = 1 … u5 = 5). Sin unidad = 0, para que vaya primero. */
export const ordenDeUnidad = (id?: UnidadId): number => (id ? Number(id.slice(1)) : 0);
