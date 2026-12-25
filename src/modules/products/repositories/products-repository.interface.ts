import type { Prisma } from '@prisma/client';
import type { StockState } from '../../stock/stock-rules';

export const PRODUCTS_REPOSITORY = Symbol('PRODUCTS_REPOSITORY');

export type ProductSortKey = 'nom' | 'prixVente' | 'createdAt';

/** Un produit tel que le service le manipule, indépendant de Prisma. Montants en GNF (`bigint`). */
export interface ProductRow {
  id: string;
  nom: string;
  unit: { id: string; nom: string; decimale: boolean };
  category: { id: string; nom: string } | null;
  supplierId: string | null;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixMinGros: bigint | null;
  prixAchat: bigint;
  coutRevient: bigint;
  seuilAlerte: number;
  datePeremption: Date | null;
  codeBarres: string | null;
  codeInterne: boolean;
  imageUrl: string | null;
  actif: boolean;
  /** Stock en unité de base : la somme des mouvements (0 si aucun). */
  stock: number;
  createdAt: Date;
}

/** Conditionnement trouvé en scannant son code-barres. */
export interface ScannedPackaging {
  id: string;
  nom: string;
  quantiteBase: number;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixMinGros: bigint | null;
}

/** Un produit actif, avec ses conditionnements actifs et son stock : de quoi le copier sur un appareil. */
export interface CatalogRow {
  id: string;
  nom: string;
  unitId: string;
  categoryId: string | null;
  supplierId: string | null;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixMinGros: bigint | null;
  prixAchat: bigint;
  coutRevient: bigint;
  seuilAlerte: number;
  codeBarres: string | null;
  imageUrl: string | null;
  createdAt: Date;
  stock: number;
  packagings: {
    id: string;
    nom: string;
    quantiteBase: number;
    prixVente: bigint | null;
    prixMin: bigint | null;
    prixMinGros: bigint | null;
    codeBarres: string | null;
  }[];
}

export interface ProductListFilters {
  search?: string;
  categoryId?: string;
  supplierId?: string;
  withoutSupplier?: boolean;
  stockState?: StockState;
  actif?: boolean;
  sortBy: ProductSortKey;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

/**
 * Travail à faire dans la transaction qui crée le produit (ajout rapide : stock de départ,
 * coût inconnu). S'il échoue, le produit n'est pas créé.
 */
export type ProductCreationHook = (
  tx: Prisma.TransactionClient,
  productId: string,
) => Promise<void>;

export interface NewProduct {
  /** Donné par l'appareil ; sinon le dépôt en crée un. */
  id?: string;
  nom: string;
  unitId: string;
  categoryId: string | null;
  supplierId: string | null;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixMinGros: bigint | null;
  prixAchat: bigint;
  seuilAlerte: number;
  datePeremption: Date | null;
  codeBarres: string | null;
  imageUrl: string | null;
}

/** L'unité ne change jamais : le stock est tenu dans cette unité (ADR 0007). */
export interface ProductChanges {
  nom?: string;
  categoryId?: string | null;
  supplierId?: string | null;
  prixVente?: bigint | null;
  prixMin?: bigint | null;
  prixMinGros?: bigint | null;
  prixAchat?: bigint;
  seuilAlerte?: number;
  datePeremption?: Date | null;
  codeBarres?: string | null;
  /** Faux dès qu'un code saisi à la main remplace un code interne. */
  codeInterne?: boolean;
  imageUrl?: string | null;
  actif?: boolean;
}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface IProductsRepository {
  list(
    boutiqueId: string,
    filters: ProductListFilters,
  ): Promise<{ items: ProductRow[]; total: number }>;
  findById(id: string, boutiqueId: string): Promise<ProductRow | null>;
  /** Seulement la photo gardée en base (`undefined` : produit inconnu). */
  findImage(id: string, boutiqueId: string): Promise<string | null | undefined>;
  /** Une page du catalogue actif, dans un ordre stable (par identifiant). */
  listCatalog(
    boutiqueId: string,
    page: { skip: number; take: number },
  ): Promise<{ items: CatalogRow[]; total: number }>;
  /** Produit actif trouvé par son code-barres ou par celui d'un de ses conditionnements. */
  findActiveByBarcode(
    boutiqueId: string,
    code: string,
  ): Promise<{
    product: ProductRow;
    packaging: ScannedPackaging | null;
  } | null>;
  /** RG-15 : qui porte déjà ce code (produit ou conditionnement actifs) ? */
  findBarcodeOwner(
    boutiqueId: string,
    code: string,
    excludeProductId?: string,
  ): Promise<{ productId: string; nom: string } | null>;
  findUnit(
    id: string,
    boutiqueId: string,
  ): Promise<{
    id: string;
    nom: string;
    decimale: boolean;
    actif: boolean;
  } | null>;
  findCategory(
    id: string,
    boutiqueId: string,
  ): Promise<{ id: string; actif: boolean } | null>;
  findSupplier(
    id: string,
    boutiqueId: string,
  ): Promise<{ id: string; actif: boolean } | null>;
  /** Crée le produit et la première ligne de l'historique des prix, ensemble. */
  create(
    boutiqueId: string,
    userId: string,
    data: NewProduct,
    inTransaction?: ProductCreationHook,
  ): Promise<ProductRow>;
  /**
   * Donne au produit un code interne EAN-13 (PRD-03, RG-16), le premier libre de la
   * boutique. Deux demandes en même temps ne reçoivent jamais le même code.
   */
  assignInternalCode(
    id: string,
    boutiqueId: string,
  ): Promise<ProductRow | null>;
  /** Met à jour ; avec `recordPrice`, ajoute une ligne à l'historique des prix. */
  update(
    id: string,
    boutiqueId: string,
    userId: string,
    changes: ProductChanges,
    recordPrice: boolean,
  ): Promise<ProductRow | null>;
}
