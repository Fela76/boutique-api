export const SALES_ADMIN_REPOSITORY = Symbol('SALES_ADMIN_REPOSITORY');

export interface SaleListFilters {
  /** Absent : toutes les ventes (admin) ; présent : seulement celles de ce vendeur. */
  userId?: string;
  from?: Date;
  to?: Date;
  search?: string;
  productId?: string;
  statut?: 'VALIDEE' | 'ANNULEE';
  deviceId?: string;
  moyen?: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';
  type?: 'COMPTANT' | 'CREDIT';
  customerId?: string;
  categoryId?: string;
  minTotal?: number;
  maxTotal?: number;
}

export interface SaleSort {
  by: 'date' | 'total';
  order: 'asc' | 'desc';
}

export interface SaleListRow {
  id: string;
  numero: string;
  statut: 'VALIDEE' | 'ANNULEE';
  occurredAt: Date;
  vendeur: string;
  client: string | null;
  clientId: string | null;
  articles: number;
  total: bigint;
  montantRegle: bigint;
  resteDu: bigint;
}

export interface SalesTotals {
  nombre: number;
  total: bigint;
  encaisse: bigint;
  credit: bigint;
  remises: bigint;
}

export interface CancelInput {
  motif: string;
  userId: string;
  deviceId: string | null;
  now: Date;
}

export type CancelOutcome = 'cancelled' | 'notFound' | 'alreadyCancelled';

export interface ISalesAdminRepository {
  list(
    boutiqueId: string,
    filters: SaleListFilters,
    page: { skip: number; take: number },
    sort?: SaleSort,
  ): Promise<{ items: SaleListRow[]; total: number }>;

  /** Le nom de la boutique, pour l'en-tête des exports. */
  shopName(boutiqueId: string): Promise<string>;

  /** Les chiffres des ventes validées qui correspondent aux filtres (RG-10 : hors annulées). */
  summary(boutiqueId: string, filters: SaleListFilters): Promise<SalesTotals>;

  /**
   * Annule la vente en une transaction (RG-11) : elle reste visible, marquée annulée,
   * le stock est remis par un mouvement ANNULATION_VENTE par ligne, et sa dette disparaît
   * (la dette d'un client ne compte que les ventes validées).
   */
  cancel(
    boutiqueId: string,
    saleId: string,
    input: CancelInput,
  ): Promise<CancelOutcome>;
}
