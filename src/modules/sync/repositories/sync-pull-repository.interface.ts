import type { PaymentMethod, ProfilBoutique } from '@prisma/client';

export const SYNC_PULL_REPOSITORY = Symbol('SYNC_PULL_REPOSITORY');

/** Ce que la boutique envoie à l'appareil pour vendre et imprimer hors ligne. */
export interface PullBoutiqueRow {
  nom: string;
  profil: ProfilBoutique;
  adresse: string | null;
  telephone: string | null;
  plafondRemisePct: number;
  slogan: string | null;
  quartier: string | null;
  ville: string | null;
  telephone2: string | null;
  whatsapp: string | null;
  rccm: string | null;
  nif: string | null;
  recuAfficheLogo: boolean;
  recuAfficheAdresse: boolean;
  recuAfficheTelephones: boolean;
  recuAfficheLegal: boolean;
  recuAfficheQr: boolean;
  recuLargeurMm: number;
  messageRecu: string | null;
  moyensPaiement: PaymentMethod[];
  numeroMarchand: string | null;
}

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
  prixMinGros: bigint | null;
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
  prixMinGros: bigint | null;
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
  ordre: number;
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

  /** La boutique pour l'appareil : nom, reçu, moyens de paiement. Jamais le logo (il peut peser lourd). */
  boutique(b: string): Promise<PullBoutiqueRow | null>;
  /** L'appareil de la session et son plus grand numéro de reçu. */
  device(b: string, deviceId: string): Promise<PullDeviceRow | null>;
}

export interface PullDeviceRow {
  id: string;
  code: string;
  nom: string;
  dernierNumero: number;
}
