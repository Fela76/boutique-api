/**
 * Le prix négocié à la vente (RG-26) : prix indicatif, prix minimum, remise permise.
 * Sans base ni effet de bord. Copie identique : `boutique-web/src/lib/domain/sale-price.ts`.
 * Tous les prix sont ceux d'UNE unité saisie (une pièce, ou un carton), en GNF.
 */
/** Les deux tarifs d'une même unité vendable : le détail (au client de passage) et le gros. */
export type Tarif = 'DETAIL' | 'GROS';
export const TARIFS: readonly Tarif[] = ['DETAIL', 'GROS'];

/**
 * Les prix d'une unité vendable (la pièce, ou un conditionnement). `prixVente` (indicatif) et
 * `prixMin` sont le tarif DÉTAIL ; `prixMinGros` est le minimum du tarif GROS (facultatif :
 * absent, le détail s'applique). Il n'y a pas de prix indicatif gros : le prix se négocie.
 */
export interface PricedProduct {
  prixVente: number | null;
  prixMin: number | null;
  prixMinGros?: number | null;
}

export interface PricedPackaging extends PricedProduct {
  quantiteBase: number;
}

/**
 * Le prix proposé. Pour un carton : son prix, sinon celui de la pièce × le contenu.
 * `null` : à saisir.
 */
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
 * Le prix minimum pour le tarif choisi. Vendre en carton ne contourne pas le minimum de la pièce.
 * Au tarif gros : le minimum gros s'il existe, sinon celui du détail.
 * `null` : aucun minimum.
 */
export function minimumPrice(
  product: PricedProduct,
  packaging: PricedPackaging | null,
  tarif: Tarif = 'DETAIL',
): number | null {
  const own = (level: PricedProduct): number | null =>
    tarif === 'GROS' ? (level.prixMinGros ?? level.prixMin) : level.prixMin;
  if (packaging === null) return own(product);
  const pack = own(packaging);
  if (pack !== null) return pack;
  const unit = own(product);
  return unit === null ? null : Math.round(unit * packaging.quantiteBase);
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
