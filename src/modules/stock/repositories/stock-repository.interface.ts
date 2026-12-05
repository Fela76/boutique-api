import type { StockSortKey } from '../dto/stock.dto';
import type { StockState } from '../stock-rules';

export const STOCK_REPOSITORY = Symbol('STOCK_REPOSITORY');

/** Un produit actif et son stock, tel que le service le manipule. */
export interface StockRow {
  productId: string;
  nom: string;
  unit: { id: string; nom: string; decimale: boolean };
  category: { id: string; nom: string } | null;
  imageUrl: string | null;
  supplierId: string | null;
  /** Stock en unité de base : le cache du total des mouvements (0 si aucun). */
  quantite: number;
  seuilAlerte: number;
  coutRevient: bigint;
  datePeremption: Date | null;
  packagings: { id: string; nom: string; quantiteBase: number }[];
}

export interface StockListFilters {
  search?: string;
  categoryId?: string;
  supplierId?: string;
  withoutSupplier?: boolean;
  state?: StockState;
  /** Produits en stock dont la péremption est avant cette date. */
  expiresBefore?: Date;
  sortBy: StockSortKey;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

/** Une ligne du résumé : une catégorie (ou « sans catégorie ») et ses produits actifs. */
export interface StockSummaryRow {
  categoryId: string | null;
  categoryNom: string | null;
  produits: number;
  /** GNF, arrondi au franc par produit. */
  valeur: bigint;
  normal: number;
  faible: number;
  epuise: number;
  negatif: number;
  bientotPerimes: number;
}

export interface IStockRepository {
  list(
    boutiqueId: string,
    filters: StockListFilters,
  ): Promise<{ items: StockRow[]; total: number }>;

  summary(boutiqueId: string, expiresBefore: Date): Promise<StockSummaryRow[]>;
}
