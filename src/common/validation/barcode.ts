import { LIMITS } from './rules';

const ALLOWED = /^[A-Za-z0-9-]+$/;
/** Longueurs qui portent une clé de contrôle GS1 : EAN-8, UPC-A, EAN-13, ITF-14. */
const CHECKED_LENGTHS = new Set([8, 12, 13, 14]);

/** Clé de contrôle GS1 (identique pour EAN-8, UPC-A, EAN-13 et ITF-14) : poids 3, 1, 3… depuis la droite. */
export function hasValidGs1Checksum(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 2) {
    return false;
  }
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

export type BarcodeVerdict = 'ok' | 'invalid' | 'checksum';

/** 4 à 32 caractères A-Z a-z 0-9 et tiret ; si 8, 12, 13 ou 14 chiffres, la clé de contrôle est vérifiée. */
export function checkBarcode(value: unknown): BarcodeVerdict {
  if (typeof value !== 'string') {
    return 'invalid';
  }
  if (
    value.length < LIMITS.barcode.min ||
    value.length > LIMITS.barcode.max ||
    !ALLOWED.test(value)
  ) {
    return 'invalid';
  }
  if (/^\d+$/.test(value) && CHECKED_LENGTHS.has(value.length)) {
    return hasValidGs1Checksum(value) ? 'ok' : 'checksum';
  }
  return 'ok';
}
