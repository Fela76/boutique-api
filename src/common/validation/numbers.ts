import {
  MAX_AMOUNT,
  MAX_QUANTITY,
  MessageCode,
  PERCENT_DECIMALS,
  QUANTITY_DECIMALS,
  type MessageCodeValue,
} from './rules';

/** Nombre de décimales d'un nombre fini écrit normalement ; `null` si l'écriture est exponentielle. */
function decimalsOf(value: number): number | null {
  const text = String(value);
  if (/e/i.test(text)) {
    return null;
  }
  return text.split('.')[1]?.length ?? 0;
}

/** Montant en GNF : entier sûr, ≥ `min` (1 ou 0), ≤ `MAX_AMOUNT`. */
export function checkAmount(
  value: unknown,
  min: 0 | 1 = 1,
): MessageCodeValue | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    return MessageCode.amountInvalid;
  }
  if (value < min) {
    return MessageCode.amountMin;
  }
  return value > MAX_AMOUNT ? MessageCode.amountMax : null;
}

/**
 * Quantité : nombre fini, 3 décimales au plus (RG-17), > 0 (ou ≥ 0 pour un comptage), ≤ 1 000 000.
 * « Entier pour une unité comptée » dépend du produit : le service le vérifie (RG-17).
 */
export function checkQuantity(
  value: unknown,
  min: 'positive' | 'zero' = 'positive',
): MessageCodeValue | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return MessageCode.quantityInvalid;
  }
  const decimals = decimalsOf(value);
  if (decimals === null || decimals > QUANTITY_DECIMALS) {
    return MessageCode.quantityDecimals;
  }
  if (min === 'positive' ? value <= 0 : value < 0) {
    return MessageCode.quantityMin;
  }
  return value > MAX_QUANTITY ? MessageCode.quantityMax : null;
}

/** Pourcentage : entre 0 et 100, 2 décimales au plus. */
export function checkPercent(value: unknown): MessageCodeValue | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return MessageCode.percentInvalid;
  }
  const decimals = decimalsOf(value);
  if (
    decimals === null ||
    decimals > PERCENT_DECIMALS ||
    value < 0 ||
    value > 100
  ) {
    return MessageCode.percentInvalid;
  }
  return null;
}
