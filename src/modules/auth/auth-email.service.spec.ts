import type { EmailVerification, User } from '@prisma/client';
import type { ConfigService } from '@nestjs/config';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { ConsoleMailSender } from '../../common/mail/console-mail.sender';
import type { MailMessage } from '../../common/mail/mail.port';
import type { Env } from '../../config/env.validation';
import type { AuthenticatedUser } from '../../types/auth';
import { AuthEmailService, CODE_MAX_ATTEMPTS } from './auth-email.service';
import { PasswordHasher } from './password-hasher';
import type { IEmailRepository } from './repositories/email-repository.interface';

const NOW = new Date('2026-12-27T10:00:00Z');
const SECRET = 'x'.repeat(48);

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'admin1',
    boutiqueId: 'b1',
    nom: 'Patron',
    identifiant: '622000111',
    telephone: null,
    photoUrl: null,
    passwordHash: 'hash:secret1',
    role: 'ADMIN',
    actif: true,
    doitChangerMdp: false,
    echecsConnexion: 0,
    bloqueJusqua: null,
    email: null,
    emailVerifiedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

class FakeHasher extends PasswordHasher {
  override verify(plain: string, hash: string): Promise<boolean> {
    return Promise.resolve(hash === `hash:${plain}`);
  }
}

class FakeRepository implements IEmailRepository {
  users = new Map<string, User>([
    ['admin1', makeUser()],
    [
      'vendeur1',
      makeUser({ id: 'vendeur1', role: 'VENDEUR', identifiant: 'fatou' }),
    ],
    [
      'admin2',
      makeUser({
        id: 'admin2',
        identifiant: 'autre',
        email: 'pris@exemple.com',
        emailVerifiedAt: NOW,
      }),
    ],
  ]);
  pending: EmailVerification | null = null;
  audits = 0;
  findUserById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.get(id) ?? null);
  }
  findUserByEmail(email: string): Promise<User | null> {
    return Promise.resolve(
      [...this.users.values()].find((u) => u.email === email) ?? null,
    );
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
  findPending(userId: string): Promise<EmailVerification | null> {
    return Promise.resolve(
      this.pending?.userId === userId ? this.pending : null,
    );
  }
  replacePending(input: {
    userId: string;
    newEmail: string;
    codeHash: string;
    expiresAt: Date;
  }): Promise<void> {
    this.pending = { id: 'v1', attempts: 0, createdAt: NOW, ...input };
    return Promise.resolve();
  }
  addFailedAttempt(): Promise<number> {
    if (this.pending === null) return Promise.resolve(0);
    this.pending = { ...this.pending, attempts: this.pending.attempts + 1 };
    return Promise.resolve(this.pending.attempts);
  }
  deletePending(): Promise<void> {
    this.pending = null;
    return Promise.resolve();
  }
  confirmEmail(user: User, newEmail: string, now: Date): Promise<void> {
    this.users.set(user.id, { ...user, email: newEmail, emailVerifiedAt: now });
    this.pending = null;
    this.audits += 1;
    return Promise.resolve();
  }
}

const current = (userId: string): AuthenticatedUser =>
  ({ userId, sessionId: 's1', deviceId: null }) as unknown as AuthenticatedUser;

function setup(): {
  service: AuthEmailService;
  repo: FakeRepository;
  mail: ConsoleMailSender;
} {
  const repo = new FakeRepository();
  const mail = new ConsoleMailSender();
  const config = { get: () => SECRET } as unknown as ConfigService<Env, true>;
  return {
    service: new AuthEmailService(repo, mail, new FakeHasher(), config),
    repo,
    mail,
  };
}

function codeOf(message: MailMessage | undefined): string {
  const match = /\b(\d{6})\b/.exec(message?.text ?? '');
  if (match?.[1] === undefined) throw new Error('Aucun code dans l’e-mail');
  return match[1];
}

async function codeError(promise: Promise<unknown>): Promise<AppException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppException) return error;
    throw error;
  }
  throw new Error('Une erreur était attendue');
}

describe('AuthEmailService', () => {
  it('envoie un code à la nouvelle adresse et ne garde que son empreinte', async () => {
    const { service, repo, mail } = setup();
    const state = await service.request(
      current('admin1'),
      { email: 'patron@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]?.to).toBe('patron@exemple.com');
    expect(repo.pending?.codeHash).not.toContain(codeOf(mail.outbox[0]));
    expect(state).toEqual({
      email: null,
      enAttente: 'patron@exemple.com',
      codeExpireLe: '2026-12-27T10:10:00.000Z',
    });
  });

  it('exige le mot de passe actuel', async () => {
    const { service, mail } = setup();
    const error = await codeError(
      service.request(
        current('admin1'),
        { email: 'patron@exemple.com', motDePasse: 'faux' },
        NOW,
      ),
    );
    expect(error.code).toBe(ErrorCode.WRONG_PASSWORD);
    expect(mail.outbox).toHaveLength(0);
  });

  it('refuse un vendeur', async () => {
    const { service, mail } = setup();
    const error = await codeError(
      service.request(
        current('vendeur1'),
        { email: 'v@exemple.com', motDePasse: 'secret1' },
        NOW,
      ),
    );
    expect(error.code).toBe(ErrorCode.EMAIL_NOT_ALLOWED);
    expect(error.getStatus()).toBe(403);
    expect(mail.outbox).toHaveLength(0);
  });

  it('refuse une adresse déjà prise par un autre compte', async () => {
    const { service } = setup();
    const error = await codeError(
      service.request(
        current('admin1'),
        { email: 'pris@exemple.com', motDePasse: 'secret1' },
        NOW,
      ),
    );
    expect(error.code).toBe(ErrorCode.EMAIL_ALREADY_USED);
  });

  it('vérifie avec le bon code : l’adresse devient celle du compte', async () => {
    const { service, repo, mail } = setup();
    await service.request(
      current('admin1'),
      { email: 'patron@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    const state = await service.verify(
      current('admin1'),
      { code: codeOf(mail.outbox[0]) },
      NOW,
    );
    expect(state).toEqual({
      email: 'patron@exemple.com',
      enAttente: null,
      codeExpireLe: null,
    });
    expect(repo.users.get('admin1')?.emailVerifiedAt).toEqual(NOW);
    expect(repo.audits).toBe(1);
  });

  it('refuse un mauvais code et dit combien d’essais restent', async () => {
    const { service, mail } = setup();
    await service.request(
      current('admin1'),
      { email: 'patron@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    const bon = codeOf(mail.outbox[0]);
    const faux = bon === '000000' ? '000001' : '000000';
    const error = await codeError(
      service.verify(current('admin1'), { code: faux }, NOW),
    );
    expect(error.code).toBe(ErrorCode.EMAIL_CODE_INVALID);
    expect(error.details).toEqual({ restants: CODE_MAX_ATTEMPTS - 1 });
  });

  it('après 5 essais ratés, le code est annulé même si le bon arrive ensuite', async () => {
    const { service, mail, repo } = setup();
    await service.request(
      current('admin1'),
      { email: 'patron@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    const bon = codeOf(mail.outbox[0]);
    const faux = bon === '000000' ? '000001' : '000000';
    let last: AppException | null = null;
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i += 1) {
      last = await codeError(
        service.verify(current('admin1'), { code: faux }, NOW),
      );
    }
    expect(last?.code).toBe(ErrorCode.EMAIL_CODE_TOO_MANY);
    expect(repo.pending).toBeNull();
    const after = await codeError(
      service.verify(current('admin1'), { code: bon }, NOW),
    );
    expect(after.code).toBe(ErrorCode.EMAIL_CODE_EXPIRED);
    expect(repo.users.get('admin1')?.email).toBeNull();
  });

  it('refuse un code expiré (plus de 10 minutes)', async () => {
    const { service, mail } = setup();
    await service.request(
      current('admin1'),
      { email: 'patron@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    const later = new Date(NOW.getTime() + 10 * 60_000);
    const error = await codeError(
      service.verify(
        current('admin1'),
        { code: codeOf(mail.outbox[0]) },
        later,
      ),
    );
    expect(error.code).toBe(ErrorCode.EMAIL_CODE_EXPIRED);
  });

  it('au changement d’adresse, avertit l’ANCIENNE adresse vérifiée', async () => {
    const { service, repo, mail } = setup();
    repo.users.set(
      'admin1',
      makeUser({ email: 'ancien@exemple.com', emailVerifiedAt: NOW }),
    );
    await service.request(
      current('admin1'),
      { email: 'nouveau@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    await service.verify(
      current('admin1'),
      { code: codeOf(mail.outbox[0]) },
      NOW,
    );
    expect(mail.outbox).toHaveLength(2);
    expect(mail.outbox[1]?.to).toBe('ancien@exemple.com');
    expect(mail.outbox[1]?.text).not.toContain('nouveau@exemple.com');
  });

  it('une première adresse ne déclenche aucun avertissement', async () => {
    const { service, mail } = setup();
    await service.request(
      current('admin1'),
      { email: 'patron@exemple.com', motDePasse: 'secret1' },
      NOW,
    );
    await service.verify(
      current('admin1'),
      { code: codeOf(mail.outbox[0]) },
      NOW,
    );
    expect(mail.outbox).toHaveLength(1);
  });

  it('si l’envoi échoue, rien n’est gardé et l’erreur est claire', async () => {
    const { service, repo } = setup();
    const failing = { send: () => Promise.reject(new Error('HTTP 500')) };
    const config = { get: () => SECRET } as unknown as ConfigService<Env, true>;
    const broken = new AuthEmailService(
      repo,
      failing,
      new FakeHasher(),
      config,
    );
    const error = await codeError(
      broken.request(
        current('admin1'),
        { email: 'patron@exemple.com', motDePasse: 'secret1' },
        NOW,
      ),
    );
    expect(error.code).toBe(ErrorCode.MAIL_UNAVAILABLE);
    expect(repo.pending).toBeNull();
    expect(service).toBeDefined();
  });
});
