/**
 * E-mail de récupération du patron (lot A), sur une vraie base PostgreSQL de test.
 * L'adaptateur « console » garde les e-mails en mémoire : le code y est lu comme le patron le lirait.
 */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ConsoleMailSender } from '../src/common/mail/console-mail.sender';
import { MAIL_SENDER } from '../src/common/mail/mail.port';
import { createValidationPipe } from '../src/common/validation/validation-error';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif2';

interface Envelope<T> {
  data: T;
  error?: {
    statusCode: number;
    code?: string;
    details?: { restants?: number };
  };
}
interface State {
  email: string | null;
  enAttente: string | null;
  codeExpireLe: string | null;
}

describe('E-mail de récupération (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let mail: ConsoleMailSender;
  let patron: string;
  let vendeur: string;

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }
  const auth = (token: string): [string, string] => [
    'Authorization',
    `Bearer ${token}`,
  ];
  const demander = (token: string, email: string, motDePasse = MOT_DE_PASSE) =>
    request(server)
      .post('/api/v1/auth/me/email')
      .set(...auth(token))
      .send({ email, motDePasse });
  const verifier = (token: string, code: string) =>
    request(server)
      .post('/api/v1/auth/me/email/verification')
      .set(...auth(token))
      .send({ code });
  const dernierCode = (): string => {
    const text = mail.outbox[mail.outbox.length - 1]?.text ?? '';
    return /\b(\d{6})\b/.exec(text)?.[1] ?? '';
  };
  const fauxCode = (bon: string): string =>
    bon === '000000' ? '000001' : '000000';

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
    server = app.getHttpServer() as App;
    await resetDatabase(prisma);
    const boutique = await prisma.boutique.create({
      data: { nom: 'Boutique Test', telephone: '+224622000111' },
    });
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    await prisma.user.createMany({
      data: [
        {
          boutiqueId: boutique.id,
          nom: 'Patron',
          identifiant: '622000111',
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId: boutique.id,
          nom: 'Patron 2',
          identifiant: '622000222',
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId: boutique.id,
          nom: 'Vendeur',
          identifiant: '622000333',
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    patron = await login('622000111');
    vendeur = await login('622000333');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    mail.outbox.length = 0;
  });

  it('au départ, le patron n’a aucun e-mail', async () => {
    const res = await request(server)
      .get('/api/v1/auth/me/email')
      .set(...auth(patron))
      .expect(200);
    expect((res.body as Envelope<State>).data).toEqual({
      email: null,
      enAttente: null,
      codeExpireLe: null,
    });
  });

  it('un vendeur ne peut ni lire ni enregistrer un e-mail', async () => {
    await request(server)
      .get('/api/v1/auth/me/email')
      .set(...auth(vendeur))
      .expect(403);
    const res = await demander(vendeur, 'v@exemple.com').expect(403);
    expect((res.body as Envelope<null>).error?.code).toBe('EMAIL_NOT_ALLOWED');
    expect(mail.outbox).toHaveLength(0);
    expect(await prisma.user.count({ where: { email: { not: null } } })).toBe(
      0,
    );
  });

  it('le mot de passe actuel est exigé', async () => {
    const res = await demander(
      patron,
      'patron@exemple.com',
      'faux-mot-de-passe',
    ).expect(403);
    expect((res.body as Envelope<null>).error?.code).toBe('WRONG_PASSWORD');
    expect(mail.outbox).toHaveLength(0);
  });

  it('refuse une adresse mal écrite', async () => {
    await demander(patron, 'pas-un-mail').expect(400);
  });

  it('mauvais code puis bon code : l’adresse est vérifiée et rien ne s’écrit en clair', async () => {
    const asked = await demander(patron, ' Patron@Exemple.COM ').expect(200);
    expect((asked.body as Envelope<State>).data.enAttente).toBe(
      'patron@exemple.com',
    );
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]?.to).toBe('patron@exemple.com');
    const bon = dernierCode();
    expect(bon).toMatch(/^\d{6}$/);

    const stored = await prisma.emailVerification.findFirst();
    expect(stored?.codeHash).not.toContain(bon);
    expect(await prisma.user.count({ where: { email: { not: null } } })).toBe(
      0,
    );

    const bad = await verifier(patron, fauxCode(bon)).expect(400);
    expect((bad.body as Envelope<null>).error?.code).toBe('EMAIL_CODE_INVALID');
    expect((bad.body as Envelope<null>).error?.details?.restants).toBe(4);

    const ok = await verifier(patron, bon).expect(200);
    expect((ok.body as Envelope<State>).data).toEqual({
      email: 'patron@exemple.com',
      enAttente: null,
      codeExpireLe: null,
    });
    const user = await prisma.user.findUnique({
      where: { identifiant: '622000111' },
    });
    expect(user?.email).toBe('patron@exemple.com');
    expect(user?.emailVerifiedAt).not.toBeNull();
    expect(await prisma.emailVerification.count()).toBe(0);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'user.email' },
    });
    expect(JSON.stringify(audit)).not.toContain('patron@exemple.com');
  });

  it('une adresse déjà vérifiée chez un autre compte est refusée', async () => {
    const res = await demander(
      await login('622000222'),
      'patron@exemple.com',
    ).expect(409);
    expect((res.body as Envelope<null>).error?.code).toBe('EMAIL_ALREADY_USED');
    expect(mail.outbox).toHaveLength(0);
  });

  it('changer d’adresse prévient l’ANCIENNE adresse, sans écrire la nouvelle en clair', async () => {
    await demander(patron, 'nouveau.patron@exemple.com').expect(200);
    await verifier(patron, dernierCode()).expect(200);
    expect(mail.outbox).toHaveLength(2);
    expect(mail.outbox[0]?.to).toBe('nouveau.patron@exemple.com');
    expect(mail.outbox[1]?.to).toBe('patron@exemple.com');
    expect(mail.outbox[1]?.text).not.toContain('nouveau.patron@exemple.com');
  });

  it('cinq mauvais codes annulent le code, même le bon ne marche plus', async () => {
    const autre = await login('622000222');
    await demander(autre, 'second@exemple.com').expect(200);
    const bon = dernierCode();
    let last = 0;
    for (let i = 0; i < 5; i += 1) {
      last = (await verifier(autre, fauxCode(bon))).status;
    }
    expect(last).toBe(429);
    const after = await verifier(autre, bon).expect(410);
    expect((after.body as Envelope<null>).error?.code).toBe(
      'EMAIL_CODE_EXPIRED',
    );
    expect(
      await prisma.user.count({ where: { email: 'second@exemple.com' } }),
    ).toBe(0);
  });

  it('un code expiré est refusé', async () => {
    await demander(patron, 'expire@exemple.com').expect(200);
    const bon = dernierCode();
    await prisma.emailVerification.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await verifier(patron, bon).expect(410);
    expect((res.body as Envelope<null>).error?.code).toBe('EMAIL_CODE_EXPIRED');
  });

  it('refuse un code qui n’a pas 6 chiffres', async () => {
    await verifier(patron, '12ab').expect(400);
  });
});
