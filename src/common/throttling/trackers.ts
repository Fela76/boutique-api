/**
 * Qui compte pour une même personne dans la limite de débit. En ligne, l'API voit surtout
 * l'adresse du serveur web : compter par adresse ferait partager le même compteur à tous.
 */
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { normalizeIdentifiant } from '../validation/identifiant';

export interface TrackedRequest {
  ip?: string;
  path?: string;
  headers?: { authorization?: string };
  body?: unknown;
}

/** Tentatives de connexion par minute pour un même compte depuis une même adresse. */
export const LOGIN_LIMIT_PER_ACCOUNT = 5;
/** Plafond par adresse, tous comptes confondus : freine qui essaie beaucoup d'identifiants. */
export const LOGIN_LIMIT_PER_IP = 30;

/** « Mot de passe oublié » : 3 demandes par heure pour un même compte, 10 par heure par adresse. */
export const FORGOT_LIMIT_PER_ACCOUNT_PER_HOUR = 3;
export const FORGOT_LIMIT_PER_IP_PER_HOUR = 10;
/** Réinitialisation par lien : 10 par heure par adresse. */
export const RESET_LIMIT_PER_IP_PER_HOUR = 10;
export const HOUR_MS = 3_600_000;

const jwt = new JwtService();

/** Un jeton à la signature juste compte par personne ; tout le reste, par adresse. */
export function userOrIpTracker(secret: string) {
  return (req: TrackedRequest): string => {
    const header = req.headers?.authorization ?? '';
    if (header.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify<{ sub?: unknown }>(header.slice(7), {
          secret,
        });
        if (typeof payload.sub === 'string') return `user:${payload.sub}`;
      } catch {
        // Jeton faux ou expiré : on compte par adresse, comme un inconnu.
      }
    }
    return `ip:${req.ip ?? ''}`;
  };
}

export function loginTracker(req: TrackedRequest): string {
  const body = req.body as { identifiant?: unknown } | undefined;
  const identifiant =
    typeof body?.identifiant === 'string'
      ? body.identifiant.trim().toLowerCase().slice(0, 64)
      : '';
  return `login:${req.ip ?? ''}:${identifiant}`;
}

export function isLoginRequest(context: ExecutionContext): boolean {
  const req = context.switchToHttp().getRequest<TrackedRequest>();
  return req.path?.endsWith('/auth/login') === true;
}

/** Le compte visé par « mot de passe oublié », sous sa forme enregistrée : « 622 00 00 01 » = « 622000001 ». */
export function forgotAccountTracker(req: TrackedRequest): string {
  const body = req.body as { identifiant?: unknown } | undefined;
  const normalized = normalizeIdentifiant(body?.identifiant);
  const key = typeof normalized === 'string' ? normalized.slice(0, 120) : '';
  return `forgot:${key}`;
}

export function pathEndsWith(
  context: ExecutionContext,
  suffix: string,
): boolean {
  const req = context.switchToHttp().getRequest<TrackedRequest>();
  return req.path?.endsWith(suffix) === true;
}
