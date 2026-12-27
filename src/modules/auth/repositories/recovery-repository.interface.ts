import type { PasswordResetToken, User } from '@prisma/client';
import type { MailBranding } from '../../../common/mail/mail-layout';

export const RECOVERY_REPOSITORY = Symbol('RECOVERY_REPOSITORY');

export type TokenWithUser = PasswordResetToken & { user: User };

/**
 * Port de la récupération du mot de passe. Lu sans filtre boutique : la personne n'est pas
 * connectée, l'identifiant et l'e-mail sont uniques sur toute la plateforme.
 */
export interface IRecoveryRepository {
  /** Un compte par identifiant (ou, si `key` contient « @ », par e-mail de récupération). */
  findByLookup(key: string): Promise<User | null>;
  findBranding(boutiqueId: string): Promise<MailBranding>;

  /** Annule les liens en attente du compte puis enregistre le nouveau (un seul valable à la fois). */
  replaceToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  findToken(tokenHash: string): Promise<TokenWithUser | null>;

  /**
   * Dans UNE transaction : marque le lien utilisé (refusé s'il l'est déjà ou s'il a expiré),
   * change le mot de passe, lève l'obligation de le changer et le blocage, ferme toutes les
   * sessions, annule les autres liens, écrit l'audit. `false` : le lien n'était plus valable.
   */
  resetPassword(input: {
    token: TokenWithUser;
    passwordHash: string;
    now: Date;
  }): Promise<boolean>;
}
