export const CATEGORIES_REPOSITORY = Symbol('CATEGORIES_REPOSITORY');

/** Une catégorie et le nombre de produits qui l'utilisent (actifs ou non). */
export interface CategoryRow {
  id: string;
  nom: string;
  actif: boolean;
  produits: number;
}

export interface CategoryChanges {
  nom?: string;
  actif?: boolean;
}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface ICategoriesRepository {
  /** Toutes les catégories de la boutique, actives ou non, triées par nom. */
  list(boutiqueId: string): Promise<CategoryRow[]>;
  create(boutiqueId: string, nom: string, id?: string): Promise<CategoryRow>;
  update(
    id: string,
    boutiqueId: string,
    changes: CategoryChanges,
  ): Promise<CategoryRow | null>;
}
