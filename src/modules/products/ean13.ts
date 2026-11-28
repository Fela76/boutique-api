/**
 * Codes-barres EAN-13 (RG-16).
 *
 * Les codes internes commencent par 2 : la plage 20–29 est réservée à l'usage
 * interne des magasins, elle ne peut pas entrer en conflit avec un code de
 * fabricant. Structure : `2` + numéro d'appareil sur 2 chiffres (00 = serveur)
 * + compteur sur 9 chiffres + clé de contrôle. Le numéro d'appareil évite que
 * deux appareils hors ligne génèrent le même code.
 */
const EAN13_PATTERN = /^\d{13}$/;
const MAX_SEQUENCE = 999_999_999;
const MAX_DEVICE = 99;

export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) {
    throw new Error('Il faut exactement 12 chiffres.');
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(first12.charAt(i));
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  if (!EAN13_PATTERN.test(code)) {
    return false;
  }
  return ean13CheckDigit(code.slice(0, 12)) === Number(code.charAt(12));
}

export function internalEan13(sequence: number, deviceNumber = 0): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > MAX_SEQUENCE) {
    throw new Error(`Compteur hors limites (1 à ${MAX_SEQUENCE}).`);
  }
  if (
    !Number.isInteger(deviceNumber) ||
    deviceNumber < 0 ||
    deviceNumber > MAX_DEVICE
  ) {
    throw new Error(`Numéro d'appareil hors limites (0 à ${MAX_DEVICE}).`);
  }
  const first12 = `2${String(deviceNumber).padStart(2, '0')}${String(sequence).padStart(9, '0')}`;
  return `${first12}${ean13CheckDigit(first12)}`;
}

export function isInternalEan13(code: string): boolean {
  return isValidEan13(code) && code.startsWith('2');
}
