import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Env } from '../../config/env.validation';
import type { AccessTokenPayload } from '../../types/auth';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Jeton d'accès : JWT court (15 min par défaut).
 * Jeton de renouvellement : `<sessionId>.<secret aléatoire>`. Seul son
 * empreinte SHA-256 est gardée en base ; il change à chaque usage.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  refreshExpiry(from: Date = new Date()): Date {
    const days = this.config.get('REFRESH_TTL_DAYS', { infer: true });
    return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
  }

  signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync(payload, { expiresIn: this.accessTtlSeconds });
  }

  createRefreshToken(sessionId: string): string {
    return `${sessionId}.${randomBytes(32).toString('base64url')}`;
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /** Comparaison à temps constant de l'empreinte. */
  matches(token: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashRefreshToken(token), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }

  /** Identifiant de session porté par le jeton, ou `null` s'il est mal formé. */
  sessionIdOf(token: string): string | null {
    const [sessionId, secret] = token.split('.');
    if (sessionId === undefined || secret === undefined || secret === '') {
      return null;
    }
    return UUID_PATTERN.test(sessionId) ? sessionId : null;
  }
}
