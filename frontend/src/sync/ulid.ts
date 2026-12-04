const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Identificador ULID (26 caracteres, base32 de Crockford): 48 bits de tiempo y 80 de azar. Sirve para que el servidor
 * reconozca un registro que se reenvía (idempotencia) y ordena por fecha.
 */
export function ulid(ahora: number = Date.now()): string {
  let tiempo = '';
  let resto = Math.floor(ahora);
  for (let i = 0; i < 10; i++) {
    tiempo = CROCKFORD[resto % 32] + tiempo;
    resto = Math.floor(resto / 32);
  }
  const azar = crypto.getRandomValues(new Uint8Array(16));
  let sufijo = '';
  for (const byte of azar) sufijo += CROCKFORD[byte & 31];
  return tiempo + sufijo;
}
