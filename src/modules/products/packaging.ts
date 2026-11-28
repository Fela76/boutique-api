/**
 * Unité de base et conditionnements (RG-21), sans base ni effet de bord.
 *
 * Le stock est toujours tenu dans l'unité de base du produit (la pièce, le
 * kg…). Un conditionnement (Carton = 24 pièces) n'est qu'un multiplicateur :
 * vendre ou recevoir 1 carton déplace 24 pièces.
 *
 * Quantités à 3 décimales au plus (RG-17) : on calcule en millièmes entiers
 * pour éviter les erreurs d'arrondi des nombres à virgule.
 *
 * Le même calcul tourne côté web (hors ligne) : à garder identique.
 */
export class PackagingError extends Error {}

const MILLI = 1000;

function toMilli(quantite: number): number {
  return Math.round(quantite * MILLI);
}

/** Un conditionnement contient un nombre entier d'unités de base, > 1. */
export function assertPackagingQuantity(quantiteBase: number): void {
  if (!Number.isInteger(quantiteBase) || quantiteBase <= 1) {
    throw new PackagingError(
      'Un conditionnement contient un nombre entier d’unités, supérieur à 1.',
    );
  }
}

/** 2 cartons de 24 → 48 unités de base. */
export function toBaseQuantity(
  quantiteSaisie: number,
  quantiteBaseParCond: number,
): number {
  if (quantiteSaisie <= 0) {
    throw new PackagingError('La quantité doit être positive.');
  }
  return (toMilli(quantiteSaisie) * quantiteBaseParCond) / MILLI;
}

export interface PackagingBreakdown {
  /** Nombre de conditionnements entiers. */
  conditionnements: number;
  /** Ce qui reste en unités de base. */
  reste: number;
}

/**
 * 34 pièces avec un carton de 12 → 2 cartons + 10 pièces.
 * Un stock négatif ou nul donne 0 conditionnement et le stock tel quel.
 */
export function splitIntoPackagings(
  stockBase: number,
  quantiteBase: number,
): PackagingBreakdown {
  assertPackagingQuantity(quantiteBase);
  if (stockBase <= 0) {
    return { conditionnements: 0, reste: stockBase };
  }
  const milliStock = toMilli(stockBase);
  const milliCond = quantiteBase * MILLI;
  const conditionnements = Math.floor(milliStock / milliCond);
  return {
    conditionnements,
    reste: (milliStock - conditionnements * milliCond) / MILLI,
  };
}

/**
 * Prix de vente d'un conditionnement : son prix de gros s'il en a un,
 * sinon quantité × prix de l'unité de base.
 */
export function packagingSalePrice(
  quantiteBase: number,
  prixUnitaireBase: number,
  prixConditionnement: number | null,
): number {
  if (prixConditionnement !== null) {
    return prixConditionnement;
  }
  return quantiteBase * prixUnitaireBase;
}

/** Prix par unité de base qui découle d'un prix de carton, arrondi au franc. */
export function unitPriceFromPackaging(
  prixConditionnement: number,
  quantiteBase: number,
): number {
  assertPackagingQuantity(quantiteBase);
  return Math.round(prixConditionnement / quantiteBase);
}
