import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const CODE_DIGITS = 6;

/** Six chiffres tirés au hasard par le générateur du système (jamais Math.random). */
export function generateCode(): string {
  return randomInt(0, 10 ** CODE_DIGITS)
    .toString()
    .padStart(CODE_DIGITS, '0');
}

/**
 * Empreinte d'un code : HMAC-SHA256 lié au compte et à l'adresse, avec le secret de l'API.
 * Seule l'empreinte est stockée ; six chiffres seuls se retrouveraient en quelques secondes.
 */
export function hashCode(
  secret: string,
  userId: string,
  email: string,
  code: string,
): string {
  return createHmac('sha256', secret)
    .update(`${userId}:${email}:${code}`)
    .digest('hex');
}

/** Comparaison à temps constant de deux empreintes hexadécimales. */
export function sameHash(expected: string, received: string): boolean {
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(received, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
