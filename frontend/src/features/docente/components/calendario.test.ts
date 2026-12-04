import { describe, expect, it } from 'vitest';
import { diasDelMes, diasEntre, periodoVigente } from './calendario';

const p = (id: string, inicio: string, fin: string, cerrado = false) => ({ id, curso_id: 'c', nombre: id, inicio, fin, cerrado });

describe('calendario del curso', () => {
  it('elige el periodo en curso, luego el vencido sin cerrar, luego el próximo', () => {
    const s1 = p('s1', '2026-03-02', '2026-07-10');
    const s2 = p('s2', '2026-07-27', '2026-12-11');
    expect(periodoVigente([s1, s2], '2026-05-01')?.id).toBe('s1');
    expect(periodoVigente([s1, s2], '2026-07-20')?.id).toBe('s1');
    expect(periodoVigente([{ ...s1, cerrado: true }, s2], '2026-07-20')?.id).toBe('s2');
    expect(periodoVigente([{ ...s1, cerrado: true }], '2026-07-20')).toBeNull();
  });

  it('cuenta días y arma el mes empezando en lunes', () => {
    expect(diasEntre('2026-11-29', '2026-12-11')).toBe(12);
    expect(diasEntre('2026-12-12', '2026-12-11')).toBe(-1);
    // 1 de diciembre de 2026 es martes: una casilla vacía antes
    const dic = diasDelMes(2026, 11);
    expect(dic[0]).toBeNull();
    expect(dic[1]?.getDate()).toBe(1);
    expect(dic.filter(Boolean)).toHaveLength(31);
  });
});
