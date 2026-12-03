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

export interface ISyncRepository {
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
}
