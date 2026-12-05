export const REORDER_REPOSITORY = Symbol('REORDER_REPOSITORY');

/** Un produit au seuil ou en dessous, avec son fournisseur principal et son plus grand conditionnement. */
export interface ReorderRow {
  productId: string;
  nom: string;
  unit: { id: string; nom: string; decimale: boolean };
  supplier: { id: string; nom: string } | null;
  imageUrl: string | null;
  category: { id: string; nom: string } | null;
  /** Stock en unité de base : le cache du total des mouvements (0 si aucun). */
  quantite: number;
  seuilAlerte: number;
  coutRevient: bigint;
  /** Le plus grand conditionnement actif, s'il y en a un. */
  packaging: { id: string; nom: string; quantiteBase: number } | null;
}

export interface ReorderFilters {
  search?: string;
  supplierId?: string;
  withoutSupplier?: boolean;
}

export interface IReorderRepository {
  /** Produits actifs dont le stock est au seuil ou en dessous (stock ≤ seuil). */
  list(boutiqueId: string, filters: ReorderFilters): Promise<ReorderRow[]>;
}
