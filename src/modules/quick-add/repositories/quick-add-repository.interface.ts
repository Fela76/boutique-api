import type { Prisma } from '@prisma/client';

export const QUICK_ADD_REPOSITORY = Symbol('QUICK_ADD_REPOSITORY');

export interface QuickProduct {
  id: string;
  nom: string;
  actif: boolean;
  unite: { nom: string; decimale: boolean };
  stock: number;
  coutConnu: boolean;
  aCompleter: boolean;
}

export interface StartingStockInput {
  boutiqueId: string;
  productId: string;
  userId: string;
  deviceId: string | null;
  /** 0 : aucun mouvement. */
  quantite: number;
  coutConnu: boolean;
  aCompleter: boolean;
  now: Date;
}

export interface ArrivalInput {
  boutiqueId: string;
  productId: string;
  userId: string;
  deviceId: string | null;
  /** Identifiant du mouvement, donné par l'appareil : un envoi répété ne compte qu'une fois. */
  id?: string;
  quantite: number;
  now: Date;
}

export interface ToCompleteRow {
  id: string;
  nom: string;
  imageUrl: string | null;
  unite: string;
  stock: number;
  seuilAlerte: number;
  coutConnu: boolean;
  /** Dernier mouvement d'entrée du produit, s'il y en a un. */
  derniereEntree: {
    motif: 'STOCK_DE_DEPART' | 'ARRIVAGE' | null;
    userNom: string;
    parVendeur: boolean;
    occurredAt: Date;
  } | null;
}

export interface IQuickAddRepository {
  /** Réglage « Seuil proposé par défaut » ; 0 si vide. */
  defaultThreshold(boutiqueId: string): Promise<number>;
  setDefaultThreshold(boutiqueId: string, value: number): Promise<void>;
  /** Un produit actif dont le nom est le même (sans tenir compte des accents ni des majuscules). */
  findActiveByName(
    boutiqueId: string,
    nom: string,
  ): Promise<{ id: string; nom: string } | null>;
  findUnit(
    boutiqueId: string,
    id: string,
  ): Promise<{ nom: string; decimale: boolean; actif: boolean } | null>;
  findProduct(boutiqueId: string, id: string): Promise<QuickProduct | null>;
  findPackaging(
    boutiqueId: string,
    productId: string,
    packagingId: string,
  ): Promise<{ id: string; quantiteBase: number } | null>;
  /** Un mouvement déjà écrit (envoi répété depuis l'appareil). */
  findMovement(
    boutiqueId: string,
    id: string,
  ): Promise<{ id: string; productId: string } | null>;
  /** Dans la transaction qui crée le produit : stock de départ, coût et « À compléter ». */
  recordStartingStock(
    tx: Prisma.TransactionClient,
    input: StartingStockInput,
  ): Promise<string | null>;
  /** Arrivage sans prix : mouvement d'entrée, produit signalé dans « À compléter ». */
  recordArrival(input: ArrivalInput): Promise<string>;
  listToComplete(boutiqueId: string): Promise<ToCompleteRow[]>;
  /** Le patron a vu la fiche : elle sort de la liste. */
  markSeen(
    boutiqueId: string,
    userId: string,
    deviceId: string | null,
    id: string,
  ): Promise<boolean>;
}
