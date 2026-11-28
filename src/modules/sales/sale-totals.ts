/**
 * Calculs d'une vente, sans base ni effet de bord (RG-01, RG-07, RG-08, RG-17).
 * Montants en GNF entiers ; quantités à 3 décimales au plus.
 *
 * Le même calcul tourne côté web (hors ligne) : à garder identique, les tests
 * servent de référence commune.
 */
export type PaymentMethod = 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';

export interface SaleLineInput {
  quantite: number;
  prixUnitaire: number;
}

export interface SalePaymentInput {
  moyen: PaymentMethod;
  montant: number;
}

export interface SaleTotalsInput {
  lignes: readonly SaleLineInput[];
  remise: number;
  paiements: readonly SalePaymentInput[];
  /** Billets donnés par le client, pour la part en espèces. */
  especesDonnees?: number;
}

export interface SaleTotals {
  sousTotal: number;
  total: number;
  montantRegle: number;
  monnaieRendue: number;
  resteDu: number;
  estACredit: boolean;
}

export class SaleTotalsError extends Error {}

const MILLI = 1000;

/** Total d'une ligne, arrondi au franc : 1,5 kg à 12 000 GNF = 18 000 GNF. */
export function lineTotal(line: SaleLineInput): number {
  const milliQuantite = Math.round(line.quantite * MILLI);
  if (milliQuantite <= 0) {
    throw new SaleTotalsError('La quantité doit être positive.');
  }
  assertAmount(line.prixUnitaire, 'Le prix unitaire');
  return Math.round((milliQuantite * line.prixUnitaire) / MILLI);
}

export function computeSaleTotals(input: SaleTotalsInput): SaleTotals {
  if (input.lignes.length === 0) {
    throw new SaleTotalsError('La vente doit contenir au moins un article.');
  }
  const sousTotal = input.lignes.reduce(
    (sum, line) => sum + lineTotal(line),
    0,
  );

  assertAmount(input.remise, 'La remise');
  if (input.remise > sousTotal) {
    throw new SaleTotalsError('La remise dépasse le sous-total.');
  }
  const total = sousTotal - input.remise;

  for (const paiement of input.paiements) {
    assertAmount(paiement.montant, 'Un paiement');
  }
  const montantRegle = input.paiements.reduce((sum, p) => sum + p.montant, 0);
  if (montantRegle > total) {
    throw new SaleTotalsError('Les paiements dépassent le total de la vente.');
  }

  const partEspeces = input.paiements
    .filter((p) => p.moyen === 'ESPECES')
    .reduce((sum, p) => sum + p.montant, 0);
  const donnees = input.especesDonnees ?? partEspeces;
  assertAmount(donnees, 'Le montant donné');
  if (donnees < partEspeces) {
    throw new SaleTotalsError(
      'Le montant donné est inférieur à la part payée en espèces.',
    );
  }

  const resteDu = total - montantRegle;
  return {
    sousTotal,
    total,
    montantRegle,
    monnaieRendue: donnees - partEspeces,
    resteDu,
    estACredit: resteDu > 0,
  };
}

/** Plafond de remise du vendeur, en % du sous-total (RG-04). */
export function isDiscountAllowed(
  remise: number,
  sousTotal: number,
  plafondPct: number,
): boolean {
  return remise * 100 <= sousTotal * plafondPct;
}

function assertAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new SaleTotalsError(
      `${label} doit être un montant entier positif en GNF.`,
    );
  }
}
