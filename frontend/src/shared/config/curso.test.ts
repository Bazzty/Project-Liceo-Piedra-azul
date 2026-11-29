import { describe, expect, it } from 'vitest';
import { etiquetaCon } from './curso';

describe('etiquetaCon', () => {
  it('une las partes con « · »', () => {
    expect(etiquetaCon('Kínder A', 'Lunes')).toBe('Kínder A · Lunes');
  });

  it('salta las partes vacías: sin curso configurado no queda un « · » suelto', () => {
    expect(etiquetaCon('', 'Lunes', false, null, undefined, '  ')).toBe('Lunes');
  });
});
