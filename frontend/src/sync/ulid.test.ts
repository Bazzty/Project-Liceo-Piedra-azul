import { describe, expect, it } from 'vitest';
import { ulid } from '@/sync/ulid';

describe('ulid', () => {
  it('tiene 26 caracteres de Crockford', () => {
    expect(ulid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('codifica el tiempo en los primeros 10 caracteres (el cero es todo ceros)', () => {
    expect(ulid(0).slice(0, 10)).toBe('0000000000');
    expect(ulid(32).slice(0, 10)).toBe('0000000010');
  });

  it('el primer carácter es válido para el servidor (máximo 7) con la fecha actual', () => {
    expect(Number.parseInt(ulid(Date.now())[0], 32)).toBeLessThanOrEqual(7);
  });

  it('ordena por tiempo y no repite', () => {
    const antes = ulid(1_000_000);
    const despues = ulid(2_000_000);
    expect(antes < despues).toBe(true);
    expect(new Set(Array.from({ length: 200 }, () => ulid(5))).size).toBe(200);
  });
});
