import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { User } from '@prisma/client';
import { ConsoleMailSender } from '../../common/mail/console-mail.sender';
import type { IMailSender } from '../../common/mail/mail.port';
import type { Env } from '../../config/env.validation';
import { PasswordHasher } from './password-hasher';
import { PasswordRecoveryService } from './password-recovery.service';
import { hashResetToken } from './reset-token';
import type {
  IRecoveryRepository,
  TokenWithUser,
} from './repositories/recovery-repository.interface';

const NOW = new Date('2026-12-27T10:00:00Z');

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    boutiqueId: 'b1',
    nom: 'Patron',
    identifiant: '622000111',
    telephone: null,
    photoUrl: null,
    passwordHash: 'hash',
    role: 'ADMIN',
    actif: true,
    doitChangerMdp: false,
    echecsConnexion: 0,
    bloqueJusqua: null,
    email: 'patron@exemple.com',
    emailVerifiedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

class FakeRepository implements IRecoveryRepository {
  user: User | null = makeUser();
  tokens: TokenWithUser[] = [];
  findByLookup(): Promise<User | null> {
    return Promise.resolve(this.user);
  }
  findBranding(): Promise<{
    nom: string;
    logoUrl: string | null;
    telephone: string | null;
  }> {
    return Promise.resolve({
      nom: 'Ma boutique',
      logoUrl: null,
      telephone: '622',
    });
  }
  replaceToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    this.tokens = this.tokens.map((t) => ({ ...t, usedAt: NOW }));
    this.tokens.push({
      id: `t${this.tokens.length}`,
      usedAt: null,
      createdAt: NOW,
      user: this.user ?? makeUser(),
      ...input,
    });
    return Promise.resolve();
  }
  findToken(hash: string): Promise<TokenWithUser | null> {
    return Promise.resolve(
      this.tokens.find((t) => t.tokenHash === hash) ?? null,
    );
  }
  resetPassword(input: { token: TokenWithUser }): Promise<boolean> {
    const found = this.tokens.find((t) => t.id === input.token.id);
    if (found === undefined || found.usedAt !== null)
      return Promise.resolve(false);
    found.usedAt = NOW;
    return Promise.resolve(true);
  }
}

function setup(sender?: IMailSender) {
  const repo = new FakeRepository();
  const console_ = new ConsoleMailSender();
  const config = {
    get: () => 'https://boutik.example',
  } as unknown as ConfigService<Env, true>;
  const service = new PasswordRecoveryService(
    repo,
    sender ?? console_,
    new PasswordHasher(),
    config,
  );
  return { service, repo, mail: console_ };
}

describe('PasswordRecoveryService', () => {
  it('répond avant de chercher le compte : rien n’est fait de façon synchrone', async () => {
    const { service, mail } = setup();
    service.requestReset('622000111', NOW);
    expect(mail.outbox).toHaveLength(0);
    await service.whenIdle();
    expect(mail.outbox).toHaveLength(1);
  });

  it.each([
    ['inconnu', null],
    ['vendeur', makeUser({ role: 'VENDEUR' })],
    ['sans e-mail', makeUser({ email: null, emailVerifiedAt: null })],
    ['e-mail non vérifié', makeUser({ emailVerifiedAt: null })],
    ['désactivé', makeUser({ actif: false })],
  ])('aucun e-mail pour un compte %s', async (_nom, user) => {
    const { service, repo, mail } = setup();
    repo.user = user;
    service.requestReset('x'.repeat(5), NOW);
    await service.whenIdle();
    expect(mail.outbox).toHaveLength(0);
    expect(repo.tokens).toHaveLength(0);
  });

  it('le lien utilise WEB_URL et le jeton du lien correspond à l’empreinte gardée', async () => {
    const { service, repo, mail } = setup();
    service.requestReset('622000111', NOW);
    await service.whenIdle();
    const jeton = /#jeton=([\w-]+)/.exec(mail.outbox[0]?.text ?? '')?.[1] ?? '';
    expect(mail.outbox[0]?.text).toContain(
      'https://boutik.example/reinitialiser-mot-de-passe#jeton=',
    );
    expect(repo.tokens[0]?.tokenHash).toBe(hashResetToken(jeton));
    expect(repo.tokens[0]?.tokenHash).not.toBe(jeton);
    expect(repo.tokens[0]?.expiresAt).toEqual(new Date('2026-12-27T10:30:00Z'));
  });

  it('une erreur d’envoi est journalisée sans le jeton ni l’adresse', async () => {
    const failing: IMailSender = {
      send: () => Promise.reject(new Error('Brevo a répondu 500')),
    };
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { service, repo } = setup(failing);
    service.requestReset('622000111', NOW);
    await service.whenIdle();
    const logged = spy.mock.calls.map((call) => String(call[0])).join(' ');
    expect(logged).toContain('Brevo a répondu 500');
    expect(logged).not.toContain(repo.tokens[0]?.tokenHash ?? 'absent');
    expect(logged).not.toContain('patron@exemple.com');
    spy.mockRestore();
  });

  it('un lien remplacé par un plus récent ne vaut plus', async () => {
    const { service, mail } = setup();
    service.requestReset('622000111', NOW);
    await service.whenIdle();
    service.requestReset('622000111', NOW);
    await service.whenIdle();
    const [ancien = '', recent = ''] = mail.outbox.map(
      (m) => /#jeton=([\w-]+)/.exec(m.text)?.[1] ?? '',
    );
    await expect(service.check(ancien, NOW)).rejects.toMatchObject({
      code: 'RESET_LINK_INVALID',
    });
    await expect(service.check(recent, NOW)).resolves.toBeUndefined();
  });

  it('un lien expiré est refusé à la seconde près', async () => {
    const { service, mail } = setup();
    service.requestReset('622000111', NOW);
    await service.whenIdle();
    const jeton = /#jeton=([\w-]+)/.exec(mail.outbox[0]?.text ?? '')?.[1] ?? '';
    await expect(
      service.check(jeton, new Date('2026-12-27T10:29:59Z')),
    ).resolves.toBeUndefined();
    await expect(
      service.check(jeton, new Date('2026-12-27T10:30:00Z')),
    ).rejects.toMatchObject({
      code: 'RESET_LINK_INVALID',
    });
  });
});
