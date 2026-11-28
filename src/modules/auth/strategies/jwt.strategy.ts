import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Env } from '../../../config/env.validation';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from '../../../types/auth';

const ROLES: readonly string[] = Object.values(Role);

/** Vérifie la forme du jeton : on ne fait pas confiance à un `unknown`. */
export function isAccessTokenPayload(
  value: unknown,
): value is AccessTokenPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const p = value as Record<string, unknown>;
  return (
    typeof p['sub'] === 'string' &&
    typeof p['sid'] === 'string' &&
    typeof p['bid'] === 'string' &&
    typeof p['role'] === 'string' &&
    ROLES.includes(p['role']) &&
    (p['did'] === null || typeof p['did'] === 'string') &&
    typeof p['pwc'] === 'boolean'
  );
}

/**
 * Résout l'utilisateur courant une seule fois par requête, à partir du jeton
 * d'accès posé par le proxy Next.js dans l'en-tête `Authorization`.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService<Env, true>) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_ACCESS_SECRET', { infer: true }),
    });
  }

  validate(payload: unknown): AuthenticatedUser {
    if (!isAccessTokenPayload(payload)) {
      throw new UnauthorizedException();
    }
    return {
      userId: payload.sub,
      sessionId: payload.sid,
      boutiqueId: payload.bid,
      role: payload.role,
      deviceId: payload.did,
      mustChangePassword: payload.pwc,
    };
  }
}
