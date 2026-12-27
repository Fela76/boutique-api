/**
 * Mot de passe oublié du patron (lot B), de bout en bout sur une vraie base de test.
 * L'adaptateur « console » garde les e-mails en mémoire : le lien y est lu comme le patron le lirait.
 */
import { INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ConsoleMailSender } from '../src/common/mail/console-mail.sender';
import { MAIL_SENDER } from '../src/common/mail/mail.port';
import { createValidationPipe } from '../src/common/validation/validation-error';
import type { Env } from '../src/config/env.validation';
import { PasswordRecoveryService } from '../src/modules/auth/password-recovery.service';
import {
  generateResetToken,
  hashResetToken,
} from '../src/modules/auth/reset-token';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const ANCIEN = 'ancien-mdp1';
const NOUVEAU = 'nouveau-mdp2';
const PATRON = '622000111';

interface Envelope<T> {
  data: T;
  error?: { statusCode: number; code?: string };
}
interface Session {
  accessToken: string;
  refreshToken: string;
}

describe('Mot de passe oublié (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let mail: ConsoleMailSender;
  let recovery: PasswordRecoveryService;
  let webUrl: string;
  let patronId: string;

  function login(identifiant: string, motDePasse: string) {
    return request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse });
  }
  async function session(
    identifiant: string,
    motDePasse: string,
  ): Promise<Session> {
    const res = await login(identifiant, motDePasse).expect(200);
    return (res.body as Envelope<Session>).data;
  }
  async function oublie(
    identifiant: string,
    headers: Record<string, string> = {},
  ) {
    const res = await request(server)
      .post('/api/v1/auth/forgot-password')
      .set(headers)
      .send({ identifiant });
    await recovery.whenIdle();
    return res;
  }
  const jetonDe = (index = mail.outbox.length - 1): string => {
    const match = /#jeton=([A-Za-z0-9_-]+)/.exec(
      mail.outbox[index]?.text ?? '',
    );
    if (match?.[1] === undefined) throw new Error('Aucun lien dans l’e-mail');
    return match[1];
  };
  const sessionIdOf = (accessToken: string): string =>
    (
      JSON.parse(
        Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString(),
      ) as { sid: string }
    ).sid;
  /** Un lien valable créé directement : ne consomme pas les limites de « mot de passe oublié ». */
  async function lien(userId = patronId, minutes = 30): Promise<string> {
    const jeton = generateResetToken();
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: hashResetToken(jeton),
        expiresAt: new Date(Date.now() + minutes * 60_000),
      },
    });
    return jeton;
  }
  const reinitialiser = (jeton: string, nouveauMotDePasse = NOUVEAU) =>
    request(server)
      .post('/api/v1/auth/reset-password')
      .send({ jeton, nouveauMotDePasse });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
    mail = app.get<ConsoleMailSender>(MAIL_SENDER);
    recovery = app.get(PasswordRecoveryService);
    webUrl = app
      .get<ConfigService<Env, true>>(ConfigService)
      .get('WEB_URL', { infer: true });
    server = app.getHttpServer() as App;
    await resetDatabase(prisma);
    const boutique = await prisma.boutique.create({
      data: { nom: 'Boutique Test', telephone: '+224622000111' },
    });
    const passwordHash = await bcrypt.hash(ANCIEN, 4);
    const base = { boutiqueId: boutique.id, passwordHash };
    const verified = new Date();
    const patron = await prisma.user.create({
      data: {
        ...base,
        nom: 'Patron',
        identifiant: PATRON,
        role: 'ADMIN',
        email: 'patron@exemple.com',
        emailVerifiedAt: verified,
      },
    });
    patronId = patron.id;
    await prisma.user.createMany({
      data: [
        {
          ...base,
          nom: 'Vendeur',
          identifiant: '622000333',
          role: 'VENDEUR',
          email: 'vendeur@exemple.com',
          emailVerifiedAt: verified,
        },
        {
          ...base,
          nom: 'Remplacé',
          identifiant: '622000777',
          role: 'ADMIN',
          email: 'remplace@exemple.com',
          emailVerifiedAt: verified,
        },
        {
          ...base,
          nom: 'Sans e-mail',
          identifiant: '622000444',
          role: 'ADMIN',
        },
        {
          ...base,
          nom: 'Non vérifié',
          identifiant: '622000555',
          role: 'ADMIN',
          email: 'nonverifie@exemple.com',
        },
        {
          ...base,
          nom: 'Désactivé',
          identifiant: '622000666',
          role: 'ADMIN',
          actif: false,
          email: 'desactive@exemple.com',
          emailVerifiedAt: verified,
        },
      ],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    mail.outbox.length = 0;
  });

  it('même réponse pour tout compte, e-mail envoyé SEULEMENT au patron vérifié', async () => {
    const cas = [
      '600000000',
      '622000333',
      '622000444',
      '622000555',
      '622000666',
    ];
    const reponses = [];
    for (const identifiant of cas) {
      reponses.push(await oublie(identifiant));
    }
    expect(mail.outbox).toHaveLength(0);
    const patron = await oublie('Patron@Exemple.com');
    reponses.push(patron);
    for (const res of reponses) {
      expect(res.status).toBe(200);
      expect(res.body).toEqual(patron.body);
    }
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]?.to).toBe('patron@exemple.com');
    expect(mail.outbox[0]?.text).toContain(
      `${webUrl}/reinitialiser-mot-de-passe#jeton=`,
    );
  });

  it('le lien est construit avec WEB_URL, même avec un en-tête Host piégé', async () => {
    await oublie(PATRON, {
      Host: 'pirate.example',
      'X-Forwarded-Host': 'pirate.example',
    });
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]?.text).not.toContain('pirate.example');
    expect(mail.outbox[0]?.html).not.toContain('pirate.example');
    expect(mail.outbox[0]?.text).toContain(webUrl);
    // Seule l'empreinte est gardée, et le lien vaut 30 minutes.
    const jeton = jetonDe();
    expect(jeton.length).toBeGreaterThanOrEqual(43);
    const rows = await prisma.passwordResetToken.findMany({
      where: { userId: patronId, usedAt: null },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).not.toContain(jeton);
    const minutes = ((rows[0]?.expiresAt.getTime() ?? 0) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(28);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('un lien falsifié ou inconnu est refusé, avec un message clair', async () => {
    const res = await reinitialiser('faux-jeton-qui-nexiste-pas').expect(410);
    expect((res.body as Envelope<null>).error?.code).toBe('RESET_LINK_INVALID');
    await request(server)
      .post('/api/v1/auth/reset-password/check')
      .send({ jeton: 'inconnu' })
      .expect(410);
  });

  it('un lien remplacé par un plus récent ne marche plus', async () => {
    await oublie('622000777');
    const ancien = jetonDe();
    await oublie('622000777');
    const recent = jetonDe();
    expect(recent).not.toBe(ancien);
    await reinitialiser(ancien).expect(410);
    await request(server)
      .post('/api/v1/auth/reset-password/check')
      .send({ jeton: recent })
      .expect(204);
  });

  it('un lien expiré est refusé', async () => {
    await prisma.passwordResetToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await request(server)
      .post('/api/v1/auth/reset-password/check')
      .send({ jeton: 'x' })
      .expect(410);
    await prisma.passwordResetToken.deleteMany();
    const jeton = await lien();
    await prisma.passwordResetToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await reinitialiser(jeton).expect(410);
    expect((res.body as Envelope<null>).error?.code).toBe('RESET_LINK_INVALID');
    expect((await login(PATRON, ANCIEN)).status).toBe(200);
  });

  it('une règle de mot de passe non respectée garde le lien utilisable', async () => {
    await prisma.passwordResetToken.deleteMany();
    const jeton = await lien();
    await reinitialiser(jeton, 'court1').expect(400);
    await reinitialiser(jeton, PATRON).expect(400);
    await request(server)
      .post('/api/v1/auth/reset-password/check')
      .send({ jeton })
      .expect(204);
  });

  it('après la réinitialisation : ancien mot de passe refusé, sessions et liens annulés, confirmation envoyée', async () => {
    await prisma.passwordResetToken.deleteMany();
    await prisma.user.update({
      where: { id: patronId },
      data: { doitChangerMdp: true },
    });
    const ouverte = await session(PATRON, ANCIEN);
    const premier = await lien();
    await prisma.passwordResetToken.create({
      data: {
        userId: patronId,
        tokenHash: 'autre-lien-en-attente',
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    mail.outbox.length = 0;

    await reinitialiser(premier).expect(204);

    expect((await login(PATRON, ANCIEN)).status).toBe(401);
    const neuve = await login(PATRON, NOUVEAU).expect(200);
    expect((neuve.body as Envelope<Session>).data.accessToken).toBeTruthy();
    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: ouverte.refreshToken })
      .expect(401);
    // Le jeton d'accès déjà émis vit au plus JWT_ACCESS_TTL_SECONDS (15 min) : seule la session est coupée.
    const sessionRow = await prisma.userSession.findMany({
      where: { userId: patronId, revoqueAt: null },
    });
    expect(sessionRow.map((row) => row.id)).not.toContain(
      sessionIdOf(ouverte.accessToken),
    );

    const user = await prisma.user.findUnique({ where: { id: patronId } });
    expect(user?.doitChangerMdp).toBe(false);
    expect(
      await prisma.passwordResetToken.count({
        where: { userId: patronId, usedAt: null },
      }),
    ).toBe(0);
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]?.to).toBe('patron@exemple.com');
    expect(mail.outbox[0]?.subject).toContain('changé');
    expect(mail.outbox[0]?.text).toContain('+224622000111');
    expect(mail.outbox[0]?.text).not.toContain(premier);
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'user.password-reset' },
    });
    expect(JSON.stringify(audit)).not.toContain(premier);
    expect(JSON.stringify(audit)).not.toContain(NOUVEAU);
  });

  it('un lien déjà utilisé est refusé', async () => {
    await prisma.passwordResetToken.deleteMany();
    const jeton = await lien();
    await reinitialiser(jeton, 'encore-un-mdp3').expect(204);
    const res = await reinitialiser(jeton, 'et-un-autre4').expect(410);
    expect((res.body as Envelope<null>).error?.code).toBe('RESET_LINK_INVALID');
    expect((await login(PATRON, 'encore-un-mdp3')).status).toBe(200);
  });

  it('le jeton et le nouveau mot de passe n’apparaissent dans aucun journal', async () => {
    await prisma.passwordResetToken.deleteMany();
    const jeton = await lien();
    const written: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk: string | Uint8Array): boolean => {
      written.push(
        typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString(),
      );
      return true;
    };
    try {
      await reinitialiser(jeton, 'mdp-secret-journal5').expect(204);
      await reinitialiser(jeton, 'mdp-secret-journal5').expect(410);
    } finally {
      process.stdout.write = original;
    }
    const logs = written.join('');
    expect(logs).toContain('/auth/reset-password');
    expect(logs).not.toContain(jeton);
    expect(logs).not.toContain('mdp-secret-journal5');
  });
});
