/**
 * Une ligne de vente, sans base ni effet de bord (RG-04, RG-05, RG-21).
 *
 * Le prix vient du produit, jamais du vendeur : le prix du conditionnement s'il en a
 * un (prix de gros), sinon le prix de l'unité de base × le contenu du conditionnement.
 * La quantité qui sort du stock est toujours en unité de base.
 */
import { PackagingError, toBaseQuantity } from '../products/packaging';

export class SalePlanError extends Error {}

export interface SalePriceSource {
  /** Prix de l'unité de base, GNF. */
  prixVente: bigint;
}

export interface SalePackaging {
  nom: string;
  quantiteBase: number;
  /** Prix de gros du conditionnement ; absent : contenu × prix de l'unité. */
  prixVente: bigint | null;
}

/** Le prix d'UNE unité saisie : une pièce, ou un carton. */
export function unitPrice(
  product: SalePriceSource,
  packaging: SalePackaging | null,
): number {
  if (packaging === null) {
    return Number(product.prixVente);
  }
  return packaging.prixVente !== null
    ? Number(packaging.prixVente)
    : Number(product.prixVente) * packaging.quantiteBase;
}

/** « pièce » pour l'unité de base, « Carton de 24 » pour un conditionnement. */
export function lineLabel(
  unitName: string,
  packaging: SalePackaging | null,
): string {
  return packaging === null
    ? unitName
    : `${packaging.nom} de ${String(packaging.quantiteBase)}`;
}

/** 2 cartons de 24 → 48 unités de base, qui sortent du stock. */
export function baseQuantity(
  quantiteSaisie: number,
  packaging: SalePackaging | null,
): number {
  try {
    return toBaseQuantity(quantiteSaisie, packaging?.quantiteBase ?? 1);
  } catch (error) {
    if (error instanceof PackagingError) {
      throw new SalePlanError(error.message);
    }
    throw error;
  }
}
