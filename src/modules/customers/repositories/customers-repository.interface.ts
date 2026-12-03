import type {
  CustomerPaymentMethod,
  CustomerSortKey,
} from '../dto/customer.dto';

export const CUSTOMERS_REPOSITORY = Symbol('CUSTOMERS_REPOSITORY');

/** Un client avec ce qu'il doit. Montants en GNF (`bigint`). */
export interface CustomerRow {
  id: string;
  nom: string;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  observations: string | null;
  actif: boolean;
  /** Restes dus des ventes validées − remboursements, jamais négatif. */
  dette: bigint;
  ventes: number;
  createdAt: Date;
}

export interface CustomerListFilters {
  search?: string;
  actif?: boolean;
  avecDette?: boolean;
  sortBy: CustomerSortKey;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

export interface NewCustomer {
  id: string;
  nom: string;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  observations: string | null;
}

export type CustomerChanges = Partial<Omit<NewCustomer, 'id'>> & {
  actif?: boolean;
};

export interface CustomersSummary {
  totalDette: bigint;
  avecDette: number;
}

export interface CustomerHistory {
  ventes: {
    id: string;
    numero: string;
    statut: 'VALIDEE' | 'ANNULEE';
    total: bigint;
    resteDu: bigint;
    occurredAt: Date;
  }[];
  paiements: {
    id: string;
    montant: bigint;
    moyen: CustomerPaymentMethod;
    reference: string | null;
    occurredAt: Date;
  }[];
}

export interface CustomerPaymentInput {
  id: string;
  montant: bigint;
  moyen: CustomerPaymentMethod;
  reference: string | null;
  userId: string;
  deviceId: string | null;
  occurredAt: Date;
  /**
   * Synchronisation (SYN-12) : un remboursement fait hors ligne est toujours accepté ; s'il
   * dépasse la dette, il est enregistré et une anomalie « dette négative » est créée.
   */
  allowExceed?: boolean;
}

export type PayCustomerOutcome =
  | { kind: 'paid' }
  | { kind: 'notFound' }
  | { kind: 'exceeds'; resteDu: bigint };

export interface ICustomersRepository {
  list(
    boutiqueId: string,
    filters: CustomerListFilters,
  ): Promise<{ items: CustomerRow[]; total: number }>;

  summary(boutiqueId: string): Promise<CustomersSummary>;

  findById(id: string, boutiqueId: string): Promise<CustomerRow | null>;

  /** Un autre client actif qui a ce téléphone (mêmes chiffres), pour signaler un doublon. */
  findByPhone(
    boutiqueId: string,
    phone: string,
  ): Promise<{ id: string; nom: string } | null>;

  /** Crée le client ; si l'identifiant existe déjà (rejeu hors ligne), renvoie l'existant. */
  create(boutiqueId: string, input: NewCustomer): Promise<CustomerRow>;

  /** `null` : le client n'existe pas dans cette boutique. */
  update(
    id: string,
    boutiqueId: string,
    changes: CustomerChanges,
  ): Promise<CustomerRow | null>;

  history(id: string, boutiqueId: string): Promise<CustomerHistory>;

  /** Un remboursement, jamais au-dessus de la dette ; rejouer le même `id` ne l'enregistre pas deux fois. */
  pay(
    boutiqueId: string,
    customerId: string,
    input: CustomerPaymentInput,
  ): Promise<PayCustomerOutcome>;
}
