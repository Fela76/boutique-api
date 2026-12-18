export const SYNC_PULL_REPOSITORY = Symbol('SYNC_PULL_REPOSITORY');

/** Une ligne du journal : ses valeurs et sa position (`change_seq`). */
export interface Changed<T> {
  seq: bigint;
  row: T;
}

export interface ProductChange {
  id: string;
  nom: string;
  categoryId: string | null;
  unitId: string;
  supplierId: string | null;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixAchat: bigint;
  coutRevient: bigint;
  seuilAlerte: number;
  codeBarres: string | null;
  imageUrl: string | null;
  actif: boolean;
  createdAt: Date;
}

export interface PackagingChange {
  id: string;
  productId: string;
  nom: string;
  quantiteBase: number;
  prixVente: bigint | null;
  prixMin: bigint | null;
  codeBarres: string | null;
  actif: boolean;
}

export interface NamedChange {
  id: string;
  nom: string;
  actif: boolean;
}

export interface UnitChange extends NamedChange {
  decimale: boolean;
}

export interface CustomerChange extends NamedChange {
  telephone: string | null;
}

export interface StockChange {
  productId: string;
  quantite: number;
}

/** Une fiche supprimée par l'admin : l'appareil l'efface de sa copie. */
export interface DeletedChange {
  entity: 'product' | 'category' | 'customer';
  id: string;
}

export type PullTable =
  'products' | 'packagings' | 'categories' | 'units' | 'customers' | 'stock';

export interface ISyncPullRepository {
  products(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<ProductChange>[]>;
  packagings(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<PackagingChange>[]>;
  categories(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<NamedChange>[]>;
  units(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<UnitChange>[]>;
  customers(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<CustomerChange>[]>;
  stock(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<StockChange>[]>;
  deleted(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<DeletedChange>[]>;

  boutique(b: string): Promise<{
    nom: string;
    adresse: string | null;
    telephone: string | null;
    plafondRemisePct: number;
  } | null>;
}
