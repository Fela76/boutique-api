import type { Boutique, PaymentMethod } from '@prisma/client';

export const BOUTIQUE_REPOSITORY = Symbol('BOUTIQUE_REPOSITORY');

/** Les champs modifiables de la boutique ; `null` efface une valeur facultative. */
export interface BoutiqueChanges {
  nom?: string;
  slogan?: string | null;
  adresse?: string | null;
  quartier?: string | null;
  ville?: string | null;
  telephone?: string | null;
  telephone2?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  rccm?: string | null;
  nif?: string | null;
  logoUrl?: string | null;
  messageRecu?: string | null;
  numeroMarchand?: string | null;
  plafondRemisePct?: number;
  recuAfficheLogo?: boolean;
  recuAfficheAdresse?: boolean;
  recuAfficheTelephones?: boolean;
  recuAfficheLegal?: boolean;
  recuAfficheQr?: boolean;
  recuLargeurMm?: number;
  moyensPaiement?: PaymentMethod[];
}

/** Qui modifie : inscrit dans le journal d'audit avec l'ancienne et la nouvelle valeur. */
export interface BoutiqueActor {
  userId: string;
  deviceId: string | null;
}

export interface IBoutiqueRepository {
  findById(boutiqueId: string): Promise<Boutique | null>;
  /** Met à jour et écrit l'audit dans la même transaction (rien si rien n'a changé). */
  update(
    boutiqueId: string,
    changes: BoutiqueChanges,
    actor: BoutiqueActor,
  ): Promise<Boutique>;
}
