/**
 * Le prix négocié à la vente (RG-26) : prix indicatif, prix minimum, remise permise.
 * Sans base ni effet de bord. Copie identique : `boutique-web/src/lib/domain/sale-price.ts`.
 * Tous les prix sont ceux d'UNE unité saisie (une pièce, ou un carton), en GNF.
 */
export interface PricedProduct {
  prixVente: number | null;
  prixMin: number | null;
}

export interface PricedPackaging {
  quantiteBase: number;
  prixVente: number | null;
  prixMin: number | null;
}

/** Le prix proposé : celui du carton, sinon celui de la pièce × le contenu. `null` : à saisir. */
export function indicativePrice(
  product: PricedProduct,
  packaging: PricedPackaging | null,
): number | null {
  if (packaging === null) return product.prixVente;
  if (packaging.prixVente !== null) return packaging.prixVente;
  return product.prixVente === null
    ? null
    : Math.round(product.prixVente * packaging.quantiteBase);
}

/**
 * Le prix minimum : celui du carton, sinon celui de la pièce × le contenu (vendre en carton
 * ne contourne pas le minimum de la pièce). `null` : aucun minimum.
 */
export function minimumPrice(
  product: PricedProduct,
  packaging: PricedPackaging | null,
): number | null {
  if (packaging === null) return product.prixMin;
  if (packaging.prixMin !== null) return packaging.prixMin;
  return product.prixMin === null
    ? null
    : Math.round(product.prixMin * packaging.quantiteBase);
}

export function isBelowMinimum(price: number, minimum: number | null): boolean {
  return minimum !== null && price < minimum;
}

export interface FlooredLine {
  prixUnitaire: number;
  /** Le minimum, ou le coût, sous lequel la ligne ne doit pas descendre. */
  plancher: number | null;
}

/**
 * La plus grosse remise sur le total qui ne fait passer aucune ligne sous son plancher.
 * La remise s'applique à chaque ligne en proportion : un riz à 350 000 (plancher 320 000)
 * ne supporte pas 10 % de remise, quel que soit le reste du panier.
 */
export function maxDiscountKeepingFloors(
  sousTotal: number,
  lignes: readonly FlooredLine[],
): number {
  let max = BigInt(sousTotal);
  for (const { prixUnitaire, plancher } of lignes) {
    if (plancher === null || plancher <= 0) continue;
    if (prixUnitaire <= plancher) return 0;
    const room =
      (BigInt(sousTotal) * BigInt(prixUnitaire - plancher)) /
      BigInt(prixUnitaire);
    if (room < max) max = room;
  }
  return Number(max);
}
