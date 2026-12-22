/**
 * Qui compte pour une même personne dans la limite de débit. En ligne, l'API voit surtout
 * l'adresse du serveur web : compter par adresse ferait partager le même compteur à tous.
 */
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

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
