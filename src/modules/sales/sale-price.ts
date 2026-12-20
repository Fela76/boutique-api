/**
 * Le prix négocié à la vente (RG-26) : prix indicatif, prix minimum, remise permise.
 * Sans base ni effet de bord. Copie identique : `boutique-web/src/lib/domain/sale-price.ts`.
 * Tous les prix sont ceux d'UNE unité saisie (une pièce, ou un carton), en GNF.
 */
/** Les deux tarifs d'une même unité vendable : le détail (au client de passage) et le gros. */
export type Tarif = 'DETAIL' | 'GROS';
export const TARIFS: readonly Tarif[] = ['DETAIL', 'GROS'];

/**
 * Les prix d'une unité vendable (la pièce, ou un conditionnement). `prixVente` et `prixMin` sont
 * le tarif DÉTAIL ; `prixGros` et `prixMinGros` le tarif GROS (facultatifs : absents, le détail
 * s'applique).
 */
export interface PricedProduct {
  prixVente: number | null;
  prixMin: number | null;
  prixGros?: number | null;
  prixMinGros?: number | null;
}

export interface PricedPackaging extends PricedProduct {
  quantiteBase: number;
}

/** Le gros est « réglé » dès que son prix ou son minimum est saisi : il ne retombe plus sur le détail pour le minimum. */
function grosConfigured(level: PricedProduct): boolean {
  return (
    (level.prixGros ?? null) !== null || (level.prixMinGros ?? null) !== null
  );
}

function listedAt(level: PricedProduct, tarif: Tarif): number | null {
  return tarif === 'GROS'
    ? (level.prixGros ?? level.prixVente)
    : level.prixVente;
}

/**
 * Le prix proposé pour le tarif choisi. Pour un carton : son prix à ce tarif, sinon son prix
 * détail, sinon celui de la pièce (à ce tarif, puis détail) × le contenu. `null` : à saisir.
 */
export function indicativePrice(
  product: PricedProduct,
  packaging: PricedPackaging | null,
  tarif: Tarif = 'DETAIL',
): number | null {
  if (packaging === null) return listedAt(product, tarif);
  const own = listedAt(packaging, tarif);
  if (own !== null) return own;
  const unit = listedAt(product, tarif);
  return unit === null ? null : Math.round(unit * packaging.quantiteBase);
}

/**
 * Le prix minimum pour le tarif choisi (même ordre que le prix proposé). Vendre en carton ne
 * contourne pas le minimum de la pièce. Un gros réglé sans minimum n'a pas de minimum.
 * `null` : aucun minimum.
 */
export function minimumPrice(
  product: PricedProduct,
  packaging: PricedPackaging | null,
  tarif: Tarif = 'DETAIL',
): number | null {
  const own = (
    level: PricedProduct,
  ): { value: number | null; stop: boolean } =>
    tarif === 'GROS' && grosConfigured(level)
      ? { value: level.prixMinGros ?? null, stop: true }
      : { value: level.prixMin, stop: false };
  if (packaging === null) return own(product).value;
  const pack = own(packaging);
  if (pack.value !== null) return pack.value;
  if (pack.stop) return null;
  const unit = own(product).value;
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
