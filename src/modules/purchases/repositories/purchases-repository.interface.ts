export const PURCHASES_REPOSITORY = Symbol('PURCHASES_REPOSITORY');

export type PaymentMethodValue = 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';
export type ReceptionStatusValue = 'EN_ATTENTE' | 'PARTIEL' | 'RECU';

/** Un achat sans ses lignes. Montants en GNF (`bigint`). */
export interface PurchaseRow {
  id: string;
  numero: string;
  /** AAAA-MM-JJ. */
  date: string;
  supplier: { id: string; nom: string } | null;
  fournisseurLibre: string | null;
  /** « AJOUT_RAPIDE » : achat créé tout seul par « Ajouter du stock » (ADR 0011). */
  origine?: string | null;
  totalMarchandise: bigint;
  paye: bigint;
  statutReception: ReceptionStatusValue;
  produits: number;
  createdAt: Date;
}

export interface PurchaseLineRow {
  id: string;
  productId: string;
  nom: string;
  unite: string;
  conditionnement: string | null;
  nbConditionnements: number;
  quantiteBaseParCond: number;
  quantite: number;
  quantiteRecue: number;
  coutTotal: bigint;
  coutUnitaire: bigint;
}

export interface PurchasePaymentRow {
  id: string;
  montant: bigint;
  moyen: PaymentMethodValue;
  occurredAt: Date;
}

export interface ReceptionRow {
  id: string;
  /** AAAA-MM-JJ. */
  date: string;
  frais: bigint;
  lignes: {
    productId: string;
    nom: string;
    quantite: number;
    datePeremption: string | null;
    coutRevientUnitaire: bigint;
  }[];
}

export interface PurchaseDetailRow extends PurchaseRow {
  notes: string | null;
  creePar: string;
  lignes: PurchaseLineRow[];
  paiements: PurchasePaymentRow[];
  receptions: ReceptionRow[];
}

export interface PurchaseFilters {
  search?: string;
  supplierId?: string;
  statutPaiement?: 'PAYE' | 'PARTIEL' | 'NON_PAYE';
  statutReception?: ReceptionStatusValue;
  from?: string;
  to?: string;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

/** Ce qu'il faut savoir d'un produit pour l'acheter : actif ? unité ? conditionnements ? */
export interface PurchasableProduct {
  id: string;
  actif: boolean;
  unit: { nom: string; decimale: boolean };
  packagings: {
    id: string;
    nom: string;
    quantiteBase: number;
    actif: boolean;
  }[];
}

export interface NewPurchaseLine {
  /** Créé sur l'appareil ; absent : le repository en crée un. */
  id?: string;
  productId: string;
  packagingId: string | null;
  nbConditionnements: number;
  quantiteBaseParCond: number;
  quantite: number;
  coutTotal: bigint;
  coutUnitaire: bigint;
  datePeremption: string | null;
}

export interface NewPurchase {
  /** Créé sur l'appareil ; absent : le repository en crée un. */
  id?: string;
  date: string;
  supplierId: string | null;
  fournisseurLibre: string | null;
  notes: string | null;
  /** « AJOUT_RAPIDE » pour un achat créé par « Ajouter du stock » ; absent : achat saisi dans Achats. */
  origine?: string | null;
  totalMarchandise: bigint;
  lignes: NewPurchaseLine[];
  paiement: { montant: bigint; moyen: PaymentMethodValue } | null;
  /** `null` : la marchandise n'est pas encore arrivée. */
  reception: { frais: number } | null;
  userId: string;
  deviceId: string | null;
  now: Date;
}

export interface PurchaseReplacement {
  date: string | null;
  supplierId: string | null;
  fournisseurLibre: string | null;
  notes: string | null;
  totalMarchandise: bigint;
  lignes: NewPurchaseLine[];
  userId: string;
  deviceId: string | null;
}

export interface IPurchasesRepository {
  list(
    boutiqueId: string,
    filters: PurchaseFilters,
  ): Promise<{ items: PurchaseRow[]; total: number }>;

  findById(id: string, boutiqueId: string): Promise<PurchaseDetailRow | null>;

  findSupplier(
    id: string,
    boutiqueId: string,
  ): Promise<{ id: string; actif: boolean } | null>;

  findProducts(
    boutiqueId: string,
    productIds: string[],
  ): Promise<PurchasableProduct[]>;

  /**
   * Crée l'achat, ses lignes, son paiement initial et, si la marchandise est là, sa
   * réception, dans une seule transaction ; numéro ACH-0001… Le fournisseur de l'achat
   * devient le fournisseur habituel des produits achetés.
   */
  create(boutiqueId: string, input: NewPurchase): Promise<{ id: string }>;

  /** Remplace l'en-tête et toutes les lignes d'un achat pas encore reçu, avec trace dans le journal. */
  replace(
    boutiqueId: string,
    id: string,
    input: PurchaseReplacement,
  ): Promise<void>;
}
