/**
 * Règles du stock, sans base ni effet de bord : motifs (RG-24), état d'un
 * produit (STK-01, STK-09), écart d'inventaire (STK-06) et quantité proposée
 * dans « À commander » (STK-04).
 *
 * Quantités en unité de base, 3 décimales au plus ; montants en GNF entiers.
 */
import type { StockMovementType, StockReason } from '@prisma/client';

export class StockRuleError extends Error {}

const MILLI = 1000;
const milli = (value: number): number => Math.round(value * MILLI);

// ── Motifs (RG-24) ───────────────────────────────────────────────────────────

const EXIT_REASONS: readonly StockReason[] = [
  'PRODUIT_ENDOMMAGE',
  'DATE_DEPASSEE',
  'PRODUIT_MANQUANT',
  'CONSOMMATION_BOUTIQUE',
  'RETOUR_FOURNISSEUR',
  'AUTRE',
];

const CORRECTION_REASONS: readonly StockReason[] = [
  'PRODUIT_ENDOMMAGE',
  'DATE_DEPASSEE',
  'PRODUIT_MANQUANT',
  'ERREUR_SAISIE',
  'COMPTAGE',
  'AUTRE',
];

/** Motifs acceptés pour un type de mouvement saisi à la main. */
export function allowedReasons(
  type: StockMovementType,
): readonly StockReason[] {
  if (type === 'SORTIE') return EXIT_REASONS;
  if (type === 'CORRECTION' || type === 'INVENTAIRE') return CORRECTION_REASONS;
  return [];
}

/** « Autre » exige une précision ; un motif doit convenir au type. */
export function assertReason(
  type: StockMovementType,
  motif: StockReason,
  precision: string | null,
): void {
  if (!allowedReasons(type).includes(motif)) {
    throw new StockRuleError(
      `Ce motif ne convient pas à un mouvement ${type}.`,
    );
  }
  if (motif === 'AUTRE' && (precision === null || precision.trim() === '')) {
    throw new StockRuleError(
      'Précisez le motif quand vous choisissez « Autre ».',
    );
  }
}

/** Les mouvements de vente s'annulent en annulant la vente (STK-08). */
export function isReversible(type: StockMovementType): boolean {
  return (
    type === 'SORTIE' ||
    type === 'CORRECTION' ||
    type === 'RECEPTION' ||
    type === 'ENTREE'
  );
}

// ── État d'un produit (STK-01, STK-09) ───────────────────────────────────────

export type StockState = 'NORMAL' | 'FAIBLE' | 'EPUISE' | 'NEGATIF';

export function stockState(quantite: number, seuilAlerte: number): StockState {
  const q = milli(quantite);
  if (q < 0) return 'NEGATIF';
  if (q === 0) return 'EPUISE';
  if (q <= milli(seuilAlerte)) return 'FAIBLE';
  return 'NORMAL';
}

export const SOON_EXPIRED_DAYS = 30;

/** Une date de péremption dans les 30 jours (ou passée), stock positif. */
export function isSoonExpired(
  quantite: number,
  datePeremption: Date | null,
  today: Date,
): boolean {
  if (datePeremption === null || milli(quantite) <= 0) return false;
  const limit = today.getTime() + SOON_EXPIRED_DAYS * 24 * 60 * 60 * 1000;
  return datePeremption.getTime() <= limit;
}

// ── Inventaire (STK-06) ──────────────────────────────────────────────────────

export interface InventoryGap {
  ecart: number;
  valeurEcart: number;
}

/** Écart = compté − théorique ; valeur au coût de revient, arrondie au franc. */
export function inventoryGap(
  theorique: number,
  comptee: number,
  coutRevient: number,
): InventoryGap {
  if (milli(comptee) < 0) {
    throw new StockRuleError('La quantité comptée ne peut pas être négative.');
  }
  const ecartMilli = milli(comptee) - milli(theorique);
  return {
    ecart: ecartMilli / MILLI,
    valeurEcart: Math.round((ecartMilli * coutRevient) / MILLI),
  };
}

// ── À commander (STK-04) ─────────────────────────────────────────────────────

/**
 * Quantité proposée : de quoi remonter à 2 × le seuil, arrondie au
 * conditionnement supérieur. Règle V1 à confirmer avec le commerçant ;
 * l'admin peut toujours changer la quantité dans l'achat.
 */
export function suggestedOrderQuantity(
  quantite: number,
  seuilAlerte: number,
  quantiteBaseParCond: number,
): number {
  if (milli(quantite) > milli(seuilAlerte)) return 0;
  const besoin = milli(seuilAlerte) * 2 - milli(quantite);
  const cond = quantiteBaseParCond * MILLI;
  return Math.max(1, Math.ceil(besoin / cond));
}
