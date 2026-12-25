import type { Device, User, UserSession } from '@prisma/client';

/** Ce qu'un utilisateur change sur son propre profil. */
export interface ProfileChanges {
  nom?: string;
  telephone?: string | null;
  photoUrl?: string | null;
}

export type ActiveSession = UserSession & {
  device: Pick<Device, 'nom'> | null;
};

export const AUTH_REPOSITORY = Symbol('AUTH_REPOSITORY');

export interface NewSession {
  id: string;
  userId: string;
  deviceId: string | null;
  refreshHash: string;
  expireAt: Date;
}

/**
 * Port du module auth : le service ne connaît que cette interface.
 * Les tables `users` et `user_sessions` sont lues ici sans filtre boutique,
 * car la connexion intervient avant de connaître la boutique.
 */
export interface IAuthRepository {
  findUserByIdentifiant(identifiant: string): Promise<User | null>;
  findUserById(userId: string): Promise<User | null>;
  findActiveDevice(
    deviceId: string,
    boutiqueId: string,
  ): Promise<Device | null>;
  findDevice(deviceId: string): Promise<Device | null>;
  /** Relie une session ouverte sans appareil à celui de cette installation. */
  setSessionDevice(sessionId: string, deviceId: string): Promise<void>;
  /** État d'une session et de son appareil, pour couper une session dont l'appareil est retiré. */
  findSessionStatus(sessionId: string): Promise<SessionStatus | null>;

  /** Enregistre un échec ; `bloqueJusqua` non nul bloque le compte. */
  recordFailedLogin(
    userId: string,
    echecs: number,
    bloqueJusqua: Date | null,
  ): Promise<void>;
  resetFailedLogins(userId: string): Promise<void>;

  createSession(session: NewSession): Promise<void>;
  findSession(sessionId: string): Promise<UserSession | null>;
  /**
   * Remplace le jeton de renouvellement seulement si l'ancien est toujours
   * celui en base et la session non révoquée. `false` = un autre appel a déjà
   * fait la rotation.
   */
  rotateSession(
    sessionId: string,
    previousHash: string,
    nextHash: string,
    expireAt: Date,
  ): Promise<boolean>;
  revokeSession(sessionId: string): Promise<void>;
  revokeAllSessions(userId: string): Promise<void>;
  /**
   * Ferme les autres sessions ouvertes de l'utilisateur, sauf `exceptSessionId` ; avec `deviceId`,
   * seulement celles de cet appareil (une reconnexion remplace l'ancienne session du même navigateur).
   */
  revokeOtherSessions(
    userId: string,
    exceptSessionId: string,
    deviceId?: string,
  ): Promise<void>;

  /** Nouveau mot de passe ; lève l'obligation de le changer. */
  updatePassword(userId: string, passwordHash: string): Promise<void>;

  updateProfile(userId: string, changes: ProfileChanges): Promise<User>;
  /** Change l'identifiant et l'écrit au journal d'audit (ancien → nouveau). */
  updateIdentifiant(user: User, identifiant: string): Promise<User>;
  /** Sessions ouvertes (ni fermées ni expirées), les plus récentes d'abord. */
  listActiveSessions(userId: string): Promise<ActiveSession[]>;
}

export interface SessionStatus {
  revoked: boolean;
  /** `null` : session sans appareil. */
  deviceActive: boolean | null;
}
