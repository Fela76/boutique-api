import type { PaymentMethod } from '@prisma/client';
import type { Tarif } from '../sale-price';
export const SALES_REPOSITORY = Symbol('SALES_REPOSITORY');

export type PaymentMethodValue = 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';

/** Une vente telle que le service la manipule. Montants en GNF (`bigint`). */
export interface SaleRow {
  id: string;
  numero: string;
  statut: 'VALIDEE' | 'ANNULEE';
  occurredAt: Date;
  userId: string;
  vendeur: string;
  client: { id: string; nom: string } | null;
  sousTotal: bigint;
  remise: bigint;
  total: bigint;
  montantRegle: bigint;
  monnaieRendue: bigint;
  resteDu: bigint;
  /** Renseigné seulement pour une vente annulée (RG-11). */
  annulation: { le: Date; motif: string; par: string } | null;
  lignes: {
    id: string;
    productId: string;
    nom: string;
    libelle: string;
    quantiteSaisie: number;
    quantite: number;
    prixUnitaire: bigint;
    prixIndicatif: bigint | null;
    tarif: Tarif | null;
    totalLigne: bigint;
  }[];
  paiements: {
    moyen: PaymentMethodValue;
    montant: bigint;
    reference: string | null;
  }[];
}

/** Ce qu'il faut savoir d'un produit pour le vendre : actif ? unité ? prix ? conditionnements ? */
export interface SellableProduct {
  id: string;
  nom: string;
  actif: boolean;
  prixVente: bigint | null;
  prixMin: bigint | null;
  prixGros: bigint | null;
  prixMinGros: bigint | null;
  unit: { nom: string; decimale: boolean };
  packagings: {
    id: string;
    nom: string;
    quantiteBase: number;
    prixVente: bigint | null;
    prixMin: bigint | null;
    prixGros: bigint | null;
    prixMinGros: bigint | null;
    actif: boolean;
  }[];
}

export interface NewSaleLine {
  productId: string;
  packagingId: string | null;
  nomProduit: string;
  libelle: string;
  quantiteSaisie: number;
  /** En unité de base : ce qui sort du stock. */
  quantite: number;
  prixUnitaireSaisi: bigint;
  prixIndicatif: bigint | null;
  tarif: Tarif;
  totalLigne: bigint;
}

export interface NewSale {
  id: string;
  /** Absent : le serveur donne le prochain numéro de l'appareil (RG-18). */
  numero: string | null;
  customerId: string | null;
  sousTotal: bigint;
  remise: bigint;
  total: bigint;
  montantRegle: bigint;
  monnaieRendue: bigint;
  resteDu: bigint;
  lignes: NewSaleLine[];
  paiements: {
    moyen: PaymentMethodValue;
    montant: bigint;
    reference: string | null;
  }[];
  userId: string;
  deviceId: string | null;
  occurredAt: Date;
  /** Points « à vérifier » constatés à la réception d'une vente hors ligne, écrits avec elle. */
  anomalies: {
    type: 'PRIX_DIFFERENT' | 'PRODUIT_DESACTIVE' | 'MODIFICATION_CONCURRENTE';
    message: string;
  }[];
}

export interface ISalesRepository {
  findById(id: string, boutiqueId: string): Promise<SaleRow | null>;
  /**
   * Ce qui a été vendu à crédit à un client (ventes validées avec un reste dû, de la plus
   * ancienne à la plus récente) et ce qu'il a remboursé (du plus ancien au plus récent).
   */
  customerCredit(
    boutiqueId: string,
    customerId: string,
  ): Promise<{
    sales: { id: string; resteDu: bigint }[];
    payments: {
      id: string;
      montant: bigint;
      moyen: string;
      occurredAt: Date;
    }[];
  }>;

  /** La vente portant ce numéro de reçu (lu depuis le QR code). */
  findByNumero(numero: string, boutiqueId: string): Promise<SaleRow | null>;

  findProducts(
    boutiqueId: string,
    productIds: string[],
  ): Promise<SellableProduct[]>;

  findCustomer(
    id: string,
    boutiqueId: string,
  ): Promise<{ id: string; actif: boolean } | null>;

  /** Le plafond de remise du vendeur, en % du sous-total (RG-04). */
  discountCeiling(boutiqueId: string): Promise<number>;
  /** Les moyens de paiement que la boutique accepte (réglages). */
  acceptedPayments(boutiqueId: string): Promise<readonly PaymentMethod[]>;

  /**
   * Une seule transaction (RG-02, RG-03) : la vente, ses lignes au prix et au coût du
   * moment (RG-05), ses paiements, et un mouvement VENTE par ligne par le grand livre.
   * Le stock peut devenir négatif : une vente n'est jamais bloquée pour cela (RG-12).
   */
  create(boutiqueId: string, input: NewSale): Promise<{ id: string }>;
}
