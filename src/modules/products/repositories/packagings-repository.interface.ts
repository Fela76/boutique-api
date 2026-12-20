export const PACKAGINGS_REPOSITORY = Symbol('PACKAGINGS_REPOSITORY');

export interface PackagingRow {
  id: string;
  nom: string;
  quantiteBase: number;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixGros: bigint | null;
  prixMinGros: bigint | null;
  codeBarres: string | null;
  actif: boolean;
}

export interface PackagingWrite {
  nom: string;
  quantiteBase: number;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixGros: bigint | null;
  prixMinGros: bigint | null;
  codeBarres: string | null;
}

/** Ce que `PUT` change : jamais de suppression, ce qui disparaît est désactivé. */
export interface PackagingPlan {
  create: (PackagingWrite & { id?: string })[];
  /** Mise à jour d'un conditionnement existant ; il redevient actif. */
  update: { id: string; data: PackagingWrite }[];
  deactivate: string[];
}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface IPackagingsRepository {
  /** Tous les conditionnements du produit, actifs ou non, du plus petit au plus grand. */
  list(productId: string, boutiqueId: string): Promise<PackagingRow[]>;
  /** Applique le plan en une transaction : désactive, met à jour, puis crée. Renvoie la liste complète. */
  apply(
    productId: string,
    boutiqueId: string,
    plan: PackagingPlan,
  ): Promise<PackagingRow[]>;
}
