/**
 * Une ligne de vente, sans base ni effet de bord (RG-05, RG-21). Le prix est dans
 * `sale-price.ts` ; la quantité qui sort du stock est toujours en unité de base.
 */
import { PackagingError, toBaseQuantity } from '../products/packaging';

export class SalePlanError extends Error {}

export interface SalePackaging {
  nom: string;
  quantiteBase: number;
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
