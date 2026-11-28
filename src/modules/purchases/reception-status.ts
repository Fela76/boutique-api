/**
 * État de réception d'un achat (ACH-03, RG-14), sans base ni effet de bord.
 * Quantités en unité de base, 3 décimales au plus.
 */
export type ReceptionStatus = 'EN_ATTENTE' | 'PARTIEL' | 'RECU';

export class ReceptionError extends Error {}

export interface OrderedLine {
  quantite: number;
  quantiteRecue: number;
}

const MILLI = 1000;
const milli = (value: number): number => Math.round(value * MILLI);

export function receptionStatus(
  lines: readonly OrderedLine[],
): ReceptionStatus {
  const recu = lines.reduce((sum, line) => sum + milli(line.quantiteRecue), 0);
  if (recu === 0) return 'EN_ATTENTE';
  const complet = lines.every(
    (line) => milli(line.quantiteRecue) >= milli(line.quantite),
  );
  return complet ? 'RECU' : 'PARTIEL';
}

/** Quantité encore attendue sur une ligne. */
export function remainingQuantity(line: OrderedLine): number {
  return Math.max(0, milli(line.quantite) - milli(line.quantiteRecue)) / MILLI;
}

/** On ne reçoit jamais plus que ce qui reste à recevoir (RG-14). */
export function assertReceivable(line: OrderedLine, quantite: number): void {
  if (milli(quantite) <= 0) {
    throw new ReceptionError('La quantité reçue doit être positive.');
  }
  if (milli(quantite) > milli(remainingQuantity(line))) {
    throw new ReceptionError(
      `Il ne reste que ${String(remainingQuantity(line))} à recevoir sur cette ligne.`,
    );
  }
}
