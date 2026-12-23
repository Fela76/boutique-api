export const DELETION_REPOSITORY = Symbol('DELETION_REPOSITORY');

/** Ce que l'admin peut supprimer, quand la fiche n'a aucun historique. */
export const DELETABLE_KINDS = [
  'category',
  'customer',
  'supplier',
  'product',
  'expense',
  'expenseCategory',
  'purchase',
  'user',
  'device',
] as const;
export type DeletableKind = (typeof DELETABLE_KINDS)[number];

/** Ce qui empêche une suppression : « 3 ventes », « 1 remboursement ». */
export interface Blocker {
  /** `ventes`, `achats`, `produits`… (voir `blockerLabel`). */
  what: string;
  count: number;
}

export interface FoundRecord {
  /** Nom lisible, pour les messages et le journal. */
  label: string;
  /** Pour un utilisateur : son rôle (on ne supprime pas le dernier admin). */
  role?: 'ADMIN' | 'VENDEUR';
  /** Pour un utilisateur : actif ou non. */
  actif?: boolean;
}

export interface RemoveInput {
  userId: string;
  deviceId: string | null;
  label: string;
}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface IDeletionRepository {
  find(
    boutiqueId: string,
    kind: DeletableKind,
    id: string,
  ): Promise<FoundRecord | null>;
  blockers(
    boutiqueId: string,
    kind: DeletableKind,
    id: string,
  ): Promise<Blocker[]>;
  /** Supprime la fiche (et ses dépendances sans historique), laisse la pierre tombale et la trace. */
  remove(
    boutiqueId: string,
    kind: DeletableKind,
    id: string,
    input: RemoveInput,
  ): Promise<void>;
  /** Nombre d'administrateurs actifs, hors `exceptId`. */
  otherActiveAdmins(boutiqueId: string, exceptId: string): Promise<number>;
}
