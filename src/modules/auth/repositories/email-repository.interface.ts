import type { EmailVerification, User } from '@prisma/client';
import type { MailBranding } from '../../../common/mail/mail-layout';

export const EMAIL_REPOSITORY = Symbol('EMAIL_REPOSITORY');

/**
 * Port de l'e-mail de récupération. Les tables `users` et `email_verifications` sont lues ici
 * sans filtre boutique : l'e-mail est unique sur toute la plateforme, comme l'identifiant.
 */
export interface IEmailRepository {
  findUserById(userId: string): Promise<User | null>;
  findUserByEmail(email: string): Promise<User | null>;
  /** Nom, logo et téléphone de la boutique, pour habiller les e-mails. */
  findBranding(boutiqueId: string): Promise<MailBranding>;

  findPending(userId: string): Promise<EmailVerification | null>;
  /** Remplace l'éventuel code en attente : un seul à la fois par compte. */
  replacePending(input: {
    userId: string;
    newEmail: string;
    codeHash: string;
    expiresAt: Date;
  }): Promise<void>;
  /** Compte un essai raté et rend le total (atomique). */
  addFailedAttempt(id: string): Promise<number>;
  deletePending(userId: string): Promise<void>;

  /** Enregistre l'adresse vérifiée, ferme le code en attente, écrit l'audit (sans l'adresse). */
  confirmEmail(user: User, newEmail: string, now: Date): Promise<void>;
}
