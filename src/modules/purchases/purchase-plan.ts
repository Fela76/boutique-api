/**
 * Une ligne d'achat saisie dans un conditionnement (RG-13), sans base ni effet de
 * bord : « 10 cartons de 24 à 252 000 le carton » devient 240 pièces à 10 500 la
 * pièce, pour 2 520 000 GNF. L'état de paiement d'un achat se calcule ici aussi.
 *
 * Quantités à 3 décimales au plus ; montants en GNF entiers.
 */
import { PackagingError, toBaseQuantity } from '../products/packaging';

export class PurchaseRuleError extends Error {}

export interface PlannedLine {
  /** Quantité commandée, en unité de base. */
  quantite: number;
  /** Total de la ligne, GNF. */
  coutTotal: number;
  /** Coût d'une unité de base, hors frais, arrondi au franc. */
  coutUnitaire: number;
}

/**
 * @param nbConditionnements ce que le commerçant a saisi (10 cartons)
 * @param coutConditionnement prix d'un conditionnement (252 000)
 * @param quantiteBaseParCond 24 pour un carton de 24 ; 1 pour l'unité de base
 */
export function planLine(
  nbConditionnements: number,
  coutConditionnement: number,
  quantiteBaseParCond: number,
): PlannedLine {
  if (!(coutConditionnement >= 0)) {
    throw new PurchaseRuleError('Le coût ne peut pas être négatif.');
  }
  try {
    return {
      quantite: toBaseQuantity(nbConditionnements, quantiteBaseParCond),
      coutTotal: Math.round(nbConditionnements * coutConditionnement),
      coutUnitaire: Math.round(coutConditionnement / quantiteBaseParCond),
    };
  } catch (error) {
    if (error instanceof PackagingError) {
      throw new PurchaseRuleError(error.message);
    }
    throw error;
  }
}

export type PaymentStatus = 'PAYE' | 'PARTIEL' | 'NON_PAYE';

/** Un achat à 0 GNF n'a rien à payer : il est soldé. */
export function paymentStatus(total: number, paye: number): PaymentStatus {
  if (paye >= total) return 'PAYE';
  return paye > 0 ? 'PARTIEL' : 'NON_PAYE';
}

/** Ce qu'on doit encore sur l'achat, jamais négatif. */
export function remainingToPay(total: number, paye: number): number {
  return Math.max(0, total - paye);
}
