export const SYNC_REPOSITORY = Symbol('SYNC_REPOSITORY');

export type StoredStatus = 'APPLIQUEE' | 'A_VERIFIER' | 'REJETEE';

export interface StoredOperation {
  opId: string;
  statut: StoredStatus;
  erreur: string | null;
  /** Posé à l'arrivée de l'opération, effacé quand elle est terminée. */
  enCours: boolean;
  recuAt: Date;
}

export interface ClaimInput {
  opId: string;
  boutiqueId: string;
  deviceId: string;
  userId: string;
  type: string;
  entityId: string;
  payload: unknown;
  now: Date;
}

export interface SyncUser {
  id: string;
  role: 'ADMIN' | 'VENDEUR';
  actif: boolean;
}

/** Les fiches qu'un appareil peut modifier sans Internet. */
export type EditableKind =
  'product' | 'customer' | 'supplier' | 'category' | 'expense' | 'boutique';

export interface EditableRecord {
  /** Les champs, sous les noms qu'ils ont dans les routes de modification. */
  values: Readonly<Record<string, string | number | boolean | null>>;
  updatedAt: Date;
}

export interface ISyncRepository {
  /** La fiche telle qu'elle est aujourd'hui, pour départager deux modifications. */
  findEditable(
    boutiqueId: string,
    kind: EditableKind,
    id: string,
  ): Promise<EditableRecord | null>;

  /** Le nom donné par l'appareil à une unité ou une catégorie qu'il a créée. */
  findCreatedName(
    boutiqueId: string,
    type: 'unit.create' | 'category.create',
    entityId: string,
  ): Promise<string | null>;

  /**
   * Réserve l'opération (SYN-02). `claimed` : à toi de l'appliquer. `known` : déjà vue, voici son
   * résultat (ou « en cours » si un autre envoi la traite en ce moment).
   */
  claim(
    input: ClaimInput,
    staleBefore: Date,
  ): Promise<
    { kind: 'claimed' } | { kind: 'known'; operation: StoredOperation }
  >;

  finish(
    boutiqueId: string,
    opId: string,
    statut: StoredStatus,
    erreur: string | null,
  ): Promise<void>;

  /** Libère la réservation d'une opération qui n'a pas pu être traitée (panne passagère). */
  release(boutiqueId: string, opId: string): Promise<void>;

  findUser(boutiqueId: string, userId: string): Promise<SyncUser | null>;

  /** Y a-t-il une anomalie à vérifier sur l'un de ces objets ? */
  hasOpenAnomaly(boutiqueId: string, entityIds: string[]): Promise<boolean>;

  addAnomaly(
    boutiqueId: string,
    anomaly: {
      type: string;
      entityType: string;
      entityId: string;
      message: string;
    },
  ): Promise<void>;

  /** Date du dernier envoi reçu de cet appareil. */
  touchDevice(boutiqueId: string, deviceId: string, now: Date): Promise<void>;

  /** Le numéro de reçu d'une vente (`null` : vente inconnue). */
  saleNumero(boutiqueId: string, saleId: string): Promise<string | null>;
}
