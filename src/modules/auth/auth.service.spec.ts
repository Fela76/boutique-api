import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Device, User, UserSession } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { Env } from '../../config/env.validation';
import type { AuthenticatedUser } from '../../types/auth';
import {
  AuthService,
  LOCK_DURATION_MS,
  MAX_FAILED_LOGINS,
} from './auth.service';
import { PasswordHasher } from './password-hasher';
import type {
  ActiveSession,
  IAuthRepository,
  NewSession,
  ProfileChanges,
} from './repositories/auth-repository.interface';
import { TokenService } from './token.service';

/** Faux repository en mémoire : teste les règles sans base de données. */
class InMemoryAuthRepository implements IAuthRepository {
  users = new Map<string, User>();
  devices = new Map<string, Device>();
  sessions = new Map<string, UserSession>();

  findUserByIdentifiant(identifiant: string): Promise<User | null> {
    const found = [...this.users.values()].find(
      (u) => u.identifiant === identifiant,
    );
    return Promise.resolve(found ?? null);
  }
  findUserById(userId: string): Promise<User | null> {
    return Promise.resolve(this.users.get(userId) ?? null);
  }
  findActiveDevice(
    deviceId: string,
    boutiqueId: string,
  ): Promise<Device | null> {
    const d = this.devices.get(deviceId);
    return Promise.resolve(
      d && d.boutiqueId === boutiqueId && d.actif ? d : null,
    );
  }
  recordFailedLogin(
    userId: string,
    echecs: number,
    bloqueJusqua: Date | null,
  ): Promise<void> {
    this.patchUser(userId, { echecsConnexion: echecs, bloqueJusqua });
    return Promise.resolve();
  }
  resetFailedLogins(userId: string): Promise<void> {
    this.patchUser(userId, { echecsConnexion: 0, bloqueJusqua: null });
    return Promise.resolve();
  }
  createSession(s: NewSession): Promise<void> {
    this.sessions.set(s.id, {
      ...s,
      revoqueAt: null,
      dernierUsageAt: new Date(),
      createdAt: new Date(),
    });
    return Promise.resolve();
  }
  findSession(sessionId: string): Promise<UserSession | null> {
    return Promise.resolve(this.sessions.get(sessionId) ?? null);
  }
  rotateSession(
    id: string,
    prev: string,
    next: string,
    expireAt: Date,
  ): Promise<boolean> {
    const s = this.sessions.get(id);
    if (s === undefined || s.refreshHash !== prev || s.revoqueAt !== null) {
      return Promise.resolve(false);
    }
    this.sessions.set(id, { ...s, refreshHash: next, expireAt });
    return Promise.resolve(true);
  }
  revokeSession(id: string): Promise<void> {
    const s = this.sessions.get(id);
    if (s !== undefined) this.sessions.set(id, { ...s, revoqueAt: new Date() });
    return Promise.resolve();
  }
  revokeAllSessions(userId: string): Promise<void> {
    for (const s of this.sessions.values()) {
      if (s.userId === userId)
        this.sessions.set(s.id, { ...s, revoqueAt: new Date() });
    }
    return Promise.resolve();
  }
  updatePassword(userId: string, passwordHash: string): Promise<void> {
    this.patchUser(userId, { passwordHash, doitChangerMdp: false });
    return Promise.resolve();
  }
  updateProfile(userId: string, changes: ProfileChanges): Promise<User> {
    this.patchUser(userId, changes);
    return this.requireUser(userId);
  }
  updateIdentifiant(user: User, identifiant: string): Promise<User> {
    this.patchUser(user.id, { identifiant });
    return this.requireUser(user.id);
  }
  listActiveSessions(userId: string): Promise<ActiveSession[]> {
    return Promise.resolve(
      [...this.sessions.values()]
        .filter((s) => s.userId === userId && s.revoqueAt === null)
        .map((s) => ({ ...s, device: null })),
    );
  }
  private requireUser(userId: string): Promise<User> {
    const u = this.users.get(userId);
    return u === undefined
      ? Promise.reject(new Error('inconnu'))
      : Promise.resolve(u);
  }
  private patchUser(userId: string, patch: Partial<User>): void {
    const u = this.users.get(userId);
    if (u !== undefined) this.users.set(userId, { ...u, ...patch });
  }
}

/** Hachage simulé : rapide et lisible dans les tests. */
class FakeHasher extends PasswordHasher {
  override hash(plain: string): Promise<string> {
    return Promise.resolve(`hash:${plain}`);
  }
  override verify(plain: string, hash: string): Promise<boolean> {
    return Promise.resolve(hash === `hash:${plain}`);
  }
}

const BOUTIQUE = '0193a1f2-0000-7000-8000-00000000b001';
const NOW = new Date('2026-11-23T10:00:00Z');

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: '0193a1f2-0000-7000-8000-00000000a001',
    boutiqueId: BOUTIQUE,
    nom: 'Mariam',
    identifiant: '622000000',
    telephone: null,
    photoUrl: null,
    passwordHash: 'hash:secret1',
    role: 'VENDEUR',
    actif: true,
    doitChangerMdp: false,
    echecsConnexion: 0,
    bloqueJusqua: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function setup(): {
  service: AuthService;
  repo: InMemoryAuthRepository;
  user: User;
} {
  const env: Partial<Env> = {
    JWT_ACCESS_SECRET: 'x'.repeat(48),
    JWT_ACCESS_TTL_SECONDS: 900,
    REFRESH_TTL_DAYS: 30,
  };
  const config = new ConfigService(env) as unknown as ConfigService<Env, true>;
  const tokens = new TokenService(
    new JwtService({ secret: 'x'.repeat(48) }),
    config,
  );
  const repo = new InMemoryAuthRepository();
  const user = makeUser();
  repo.users.set(user.id, user);
  return {
    service: new AuthService(repo, new FakeHasher(), tokens),
    repo,
    user,
  };
}

describe('AuthService', () => {
  describe('login', () => {
    it('ouvre une session et renvoie les permissions du rôle', async () => {
      const { service, repo } = setup();
      const res = await service.login(
        { identifiant: '622000000', motDePasse: 'secret1' },
        NOW,
      );
      expect(res.accessToken).toEqual(expect.any(String));
      expect(res.user.permissions).toContain('sales.create');
      expect(res.user.permissions).not.toContain('sales.cancel');
      expect(repo.sessions.size).toBe(1);
    });

    it('refuse un mauvais mot de passe sans dire lequel des deux est faux', async () => {
      const { service } = setup();
      await expect(
        service.login({ identifiant: '622000000', motDePasse: 'mauvais' }, NOW),
      ).rejects.toThrow('Identifiant ou mot de passe incorrect.');
    });

    it(`bloque le compte après ${MAX_FAILED_LOGINS} échecs (CPT-02)`, async () => {
      const { service, repo, user } = setup();
      for (let i = 1; i < MAX_FAILED_LOGINS; i += 1) {
        await expect(
          service.login(
            { identifiant: '622000000', motDePasse: 'mauvais' },
            NOW,
          ),
        ).rejects.toThrow(UnauthorizedException);
      }
      await expect(
        service.login({ identifiant: '622000000', motDePasse: 'mauvais' }, NOW),
      ).rejects.toMatchObject({ code: 'LOGIN_TEMPORARILY_LOCKED' });

      // Même le bon mot de passe est refusé pendant le blocage…
      await expect(
        service.login({ identifiant: '622000000', motDePasse: 'secret1' }, NOW),
      ).rejects.toBeInstanceOf(AppException);
      // … puis accepté une fois le délai passé.
      const later = new Date(NOW.getTime() + LOCK_DURATION_MS + 1000);
      await expect(
        service.login(
          { identifiant: '622000000', motDePasse: 'secret1' },
          later,
        ),
      ).resolves.toBeDefined();
      expect(repo.users.get(user.id)?.echecsConnexion).toBe(0);
    });

    it('compte désactivé : le bon mot de passe reçoit ACCOUNT_DISABLED (403)', async () => {
      const { service, repo, user } = setup();
      repo.users.set(user.id, { ...user, actif: false });
      const failure = await service
        .login({ identifiant: '622000000', motDePasse: 'secret1' }, NOW)
        .catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(AppException);
      expect(failure).toMatchObject({ code: ErrorCode.ACCOUNT_DISABLED });
      expect((failure as AppException).getStatus()).toBe(403);
    });

    it('compte désactivé : un mauvais mot de passe ne révèle rien', async () => {
      const { service, repo, user } = setup();
      repo.users.set(user.id, { ...user, actif: false });
      await expect(
        service.login({ identifiant: '622000000', motDePasse: 'mauvais' }, NOW),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('désactivé pendant la session : /auth/me répond ACCOUNT_DISABLED (401)', async () => {
      const { service, repo, user } = setup();
      repo.users.set(user.id, { ...user, actif: false });
      const failure = await service
        .me({ userId: user.id, deviceId: null } as AuthenticatedUser)
        .catch((error: unknown) => error);
      expect(failure).toMatchObject({ code: ErrorCode.ACCOUNT_DISABLED });
      expect((failure as AppException).getStatus()).toBe(401);
    });

    it('refuse un appareil inconnu de la boutique', async () => {
      const { service } = setup();
      await expect(
        service.login(
          {
            identifiant: '622000000',
            motDePasse: 'secret1',
            deviceId: '0193a1f2-0000-7000-8000-00000000d999',
          },
          NOW,
        ),
      ).rejects.toMatchObject({ code: 'DEVICE_NOT_REGISTERED' });
    });
  });

  describe('refresh', () => {
    it('fait tourner le jeton : l’ancien ne sert plus', async () => {
      const { service } = setup();
      const first = await service.login(
        { identifiant: '622000000', motDePasse: 'secret1' },
        NOW,
      );
      const second = await service.refresh(first.refreshToken, NOW);
      expect(second.refreshToken).not.toBe(first.refreshToken);
      await expect(service.refresh(first.refreshToken, NOW)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('révoque toute la session si un ancien jeton revient (vol)', async () => {
      const { service } = setup();
      const first = await service.login(
        { identifiant: '622000000', motDePasse: 'secret1' },
        NOW,
      );
      const second = await service.refresh(first.refreshToken, NOW);
      await expect(service.refresh(first.refreshToken, NOW)).rejects.toThrow();
      // Le jeton légitime ne marche plus non plus : la session est fermée.
      await expect(service.refresh(second.refreshToken, NOW)).rejects.toThrow();
    });

    it('refuse un jeton mal formé', async () => {
      const { service } = setup();
      await expect(service.refresh('nimporte-quoi', NOW)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('changePassword', () => {
    it('lève l’obligation de changement et ferme les anciennes sessions', async () => {
      const { service, repo, user } = setup();
      repo.users.set(user.id, { ...user, doitChangerMdp: true });
      const login = await service.login(
        { identifiant: '622000000', motDePasse: 'secret1' },
        NOW,
      );
      expect(login.user.mustChangePassword).toBe(true);

      const current: AuthenticatedUser = {
        userId: user.id,
        sessionId: [...repo.sessions.keys()][0] ?? '',
        boutiqueId: BOUTIQUE,
        role: 'VENDEUR',
        deviceId: null,
        mustChangePassword: true,
      };
      const res = await service.changePassword(current, {
        motDePasseActuel: 'secret1',
        nouveauMotDePasse: 'nouveau2',
      });
      expect(res.user.mustChangePassword).toBe(false);
      await expect(service.refresh(login.refreshToken, NOW)).rejects.toThrow();
    });
  });
});
