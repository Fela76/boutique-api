import type { SupplierSortKey } from '../dto/supplier.dto';

export const SUPPLIERS_REPOSITORY = Symbol('SUPPLIERS_REPOSITORY');

/** Un fournisseur avec ce qu'on lui doit. Montants en GNF (`bigint`). */
export interface SupplierRow {
  id: string;
  nom: string;
  contact: string | null;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  email: string | null;
  actif: boolean;
  /** Achats − paiements, jamais négatif. */
  dette: bigint;
  achats: number;
  createdAt: Date;
}

export interface SupplierListFilters {
  search?: string;
  actif?: boolean;
  avecDette?: boolean;
  sortBy: SupplierSortKey;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

export interface NewSupplier {
  /** Donné par l'appareil ; sinon le dépôt en crée un. */
  id?: string;
  nom: string;
  contact: string | null;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  email: string | null;
}

export type SupplierChanges = Partial<NewSupplier> & { actif?: boolean };

export interface SuppliersSummary {
  totalDette: bigint;
  avecDette: number;
}

export interface ISuppliersRepository {
  list(
    boutiqueId: string,
    filters: SupplierListFilters,
  ): Promise<{ items: SupplierRow[]; total: number }>;

  summary(boutiqueId: string): Promise<SuppliersSummary>;

  findById(id: string, boutiqueId: string): Promise<SupplierRow | null>;

  create(boutiqueId: string, input: NewSupplier): Promise<SupplierRow>;

  /** `null` : la fiche n'existe pas dans cette boutique. */
  update(
    id: string,
    boutiqueId: string,
    changes: SupplierChanges,
  ): Promise<SupplierRow | null>;
}
