export const ANOMALIES_REPOSITORY = Symbol('ANOMALIES_REPOSITORY');

export interface AnomalyRow {
  id: string;
  type: string;
  entityType: string;
  entityId: string;
  message: string;
  resolu: boolean;
  resoluLe: Date | null;
  createdAt: Date;
}

export interface AnomalyFilters {
  resolu?: boolean;
  type?: string;
}

export interface AnomalySale {
  id: string;
  numero: string;
  statut: 'VALIDEE' | 'ANNULEE';
  total: bigint;
  vendeur: string;
  client: string | null;
  occurredAt: Date;
}

export interface AnomalyProduct {
  productId: string;
  nom: string;
  stock: number;
}

export interface IAnomaliesRepository {
  list(
    boutiqueId: string,
    filters: AnomalyFilters,
    page: { skip: number; take: number },
  ): Promise<{ items: AnomalyRow[]; total: number }>;

  /** Nombre d'anomalies encore à vérifier. */
  countOpen(boutiqueId: string): Promise<number>;

  findById(id: string, boutiqueId: string): Promise<AnomalyRow | null>;

  /** Les ventes concernées, par identifiant. */
  salesOf(boutiqueId: string, saleIds: string[]): Promise<AnomalySale[]>;

  /** Les produits de ces ventes avec leur stock actuel, par vente. */
  productsOf(
    boutiqueId: string,
    saleIds: string[],
  ): Promise<Map<string, AnomalyProduct[]>>;

  /** Marque l'anomalie traitée ; `false` si elle l'était déjà. */
  resolve(
    id: string,
    boutiqueId: string,
    userId: string,
    now: Date,
  ): Promise<boolean>;
}
