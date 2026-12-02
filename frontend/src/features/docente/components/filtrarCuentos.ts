import type { Cuento, Tema } from '@/types';
import { tipoDe } from '@/api/cuentosServidor';
import { normalizar } from '@/features/docente/components/format';

export type FiltroDeTipo = 'todos' | 'cuento' | 'actividad';

export interface FiltroDeCuentos {
  /** Lo que se escribió en el buscador. */
  texto: string;
  /** Id del tema ('' = todos). */
  temaId: string;
  tipo: FiltroDeTipo;
}

export const SIN_FILTRO: FiltroDeCuentos = { texto: '', temaId: '', tipo: 'todos' };

export const hayFiltro = (f: FiltroDeCuentos) => f.texto.trim() !== '' || f.temaId !== '' || f.tipo !== 'todos';

/** Todo lo que se puede buscar de un cuento: título, autora, texto de sus páginas y palabras. Ya sin tildes ni mayúsculas. */
const textoBuscable = (c: Cuento) =>
  normalizar([c.titulo, c.autor?.nombre ?? '', ...c.paginas.flatMap((p) => [p.textoCompleto, ...p.palabras.map((w) => w.texto)])].join(' '));

/** Cada palabra escrita debe aparecer en el cuento (en cualquier orden, sin importar tildes ni mayúsculas). */
export const coincideConBusqueda = (c: Cuento, texto: string): boolean => {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return true;
  const buscable = textoBuscable(c);
  return palabras.every((p) => buscable.includes(p));
};

export const filtrarCuentos = (lista: Cuento[], f: FiltroDeCuentos): Cuento[] =>
  lista.filter(
    (c) =>
      coincideConBusqueda(c, f.texto) &&
      (f.temaId === '' || (c.temas ?? []).some((t) => t.id === f.temaId)) &&
      (f.tipo === 'todos' || tipoDe(c) === f.tipo),
  );

/** Los temas que usan los cuentos de la lista (para ofrecer solo filtros que muestran algo). */
export const temasDe = (lista: Cuento[]): Tema[] => {
  const porId = new Map<string, Tema>();
  lista.forEach((c) => (c.temas ?? []).forEach((t) => porId.set(t.id, t)));
  return [...porId.values()];
};

/**
 * Agrupa por tema para elegir un cuento: cada uno va en un solo grupo (el tema filtrado, si lo tiene; si no, el primero
 * por orden alfabético). Los que no tienen tema van al final.
 */
export const agruparPorTema = (lista: Cuento[], preferido = ''): { tema: Tema | null; cuentos: Cuento[] }[] => {
  const grupos = new Map<string, { tema: Tema; cuentos: Cuento[] }>();
  const sinTema: Cuento[] = [];
  lista.forEach((c) => {
    const temas = [...(c.temas ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const tema = temas.find((t) => t.id === preferido) ?? temas[0];
    if (!tema) return void sinTema.push(c);
    const g = grupos.get(tema.id) ?? { tema, cuentos: [] };
    g.cuentos.push(c);
    grupos.set(tema.id, g);
  });
  const ordenados = [...grupos.values()].sort((a, b) => a.tema.nombre.localeCompare(b.tema.nombre, 'es'));
  return [...ordenados, ...(sinTema.length > 0 ? [{ tema: null, cuentos: sinTema }] : [])];
};
