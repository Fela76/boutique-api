import type { Role } from '@prisma/client';

/**
 * Utilisateur courant, résolu une seule fois par requête par `JwtStrategy` et
 * lu par `@CurrentUser()`. Un service ne recharge jamais l'utilisateur depuis
 * la base : s'il lui manque un champ, on l'ajoute ici et dans le jeton.
 */
export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
  boutiqueId: string;
  role: Role;
  deviceId: string | null;
  mustChangePassword: boolean;
}

/** Contenu du jeton d'accès (noms courts : le jeton voyage à chaque appel). */
export interface AccessTokenPayload {
  sub: string;
  sid: string;
  bid: string;
  role: Role;
  did: string | null;
  pwc: boolean;
}
