/**
 * Appareils : chaque navigateur installé est relié à une fiche appareil (A1, A2…), les reçus portent
 * son code, un appareil retiré est coupé aussitôt. Sur une vraie base PostgreSQL ; jamais sur Neon.
 */
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const UNITE = '00000000-0000-4000-8000-0000000000a1';
const PRODUIT = '00000000-0000-4000-8000-00000000d001';
const install = (n: number) => `installation-${String(n).padStart(12, '0')}`;

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code?: string; message?: string };
}
interface Session {
  accessToken: string;
  refreshToken: string;
  user: { deviceId: string | null; deviceCode: string | null };
}
interface PushResult {
  opId: string;
  statut: string;
  numero?: string | null;
}

describe('Appareils reliés aux installations (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let boutiqueId = '';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;

  const loginRaw = (identifiant: string, installationId?: string) =>
    request(server)
      .post('/api/v1/auth/login')
      .send({
        identifiant,
        motDePasse: MOT_DE_PASSE,
        ...(installationId === undefined ? {} : { installationId }),
      });
  // La connexion est limitée à 5 par minute et par compte : une session par (compte, navigateur).
  const sessions = new Map<string, Session>();
  const login = async (
    identifiant: string,
    installationId?: string,
    fresh = false,
  ): Promise<Session> => {
    const key = `${identifiant}|${installationId ?? ''}`;
    const known = sessions.get(key);
    if (known !== undefined && !fresh) return known;
    const session = data<Session>(
      await loginRaw(identifiant, installationId).expect(200),
    );
    sessions.set(key, session);
    return session;
  };

  /** Une vente faite hors ligne : numéro déjà donné par l'appareil. */
  const saleOp = (numero?: string) => {
    const id = randomUUID();
    return {
      opId: randomUUID(),
      type: 'sale.create',
      entityId: id,
      occurredAt: new Date().toISOString(),
      payload: {
        lignes: [{ productId: PRODUIT, quantiteSaisie: 1, prixUnitaire: 1000 }],
        paiements: [{ moyen: 'ESPECES', montant: 1000 }],
        ...(numero === undefined ? {} : { numero }),
      },
    };
  };
  const push = async (token: string, ...operations: object[]) =>
    data<{ resultats: PushResult[] }>(
      await request(server)
        .post('/api/v1/sync/push')
        .set(auth(token))
        .send({ operations })
        .expect(200),
    ).resultats;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as App;

    await resetDatabase(prisma);
    const boutique = await prisma.boutique.create({
      data: { nom: 'Chez Fodé' },
    });
    boutiqueId = boutique.id;
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    await prisma.user.createMany({
      data: [
        {
          boutiqueId,
          nom: 'Admin',
          identifiant: '622000111',
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId,
          nom: 'Vendeur 1',
          identifiant: '622000222',
          passwordHash,
          role: 'VENDEUR',
        },
        {
          boutiqueId,
          nom: 'Vendeur 2',
          identifiant: '622000333',
          passwordHash,
          role: 'VENDEUR',
        },
        {
          boutiqueId,
          nom: 'Vendeur 4',
          identifiant: '622000444',
          passwordHash,
          role: 'VENDEUR',
        },
        {
          boutiqueId,
          nom: 'Vendeur 5',
          identifiant: '622000555',
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.create({
      data: {
        id: PRODUIT,
        boutiqueId,
        unitId: UNITE,
        nom: 'Savon',
        prixVente: 1000n,
      },
    });
    admin = (await login('622000111')).accessToken;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('un même vendeur sur deux navigateurs : deux appareils A1 et A2, nommés d’après lui', async () => {
    const a = await login('622000222', install(1));
    const b = await login('622000222', install(2));
    expect(a.user.deviceCode).toBe('A1');
    expect(b.user.deviceCode).toBe('A2');
    expect(a.user.deviceId).not.toBe(b.user.deviceId);
    const devices = data<{ code: string; nom: string }[]>(
      await request(server).get('/api/v1/devices').set(auth(admin)).expect(200),
    );
    expect(devices.map((d) => [d.code, d.nom])).toEqual([
      ['A1', 'Téléphone de Vendeur 1'],
      ['A2', 'Téléphone de Vendeur 1'],
    ]);
  });

  it('revenir sur le même navigateur, même avec un autre vendeur : le même appareil', async () => {
    const again = await login('622000333', install(1));
    expect(again.user.deviceCode).toBe('A1');
  });

  it('deux appareils hors ligne en même temps donnent des numéros distincts, A1- et A2-', async () => {
    const a1 = await login('622000222', install(1));
    const a2 = await login('622000222', install(2));
    const [r1] = await push(a1.accessToken, saleOp('A1-000001'));
    const [r2] = await push(a2.accessToken, saleOp('A2-000001'));
    expect(r1?.numero).toBe('A1-000001');
    expect(r2?.numero).toBe('A2-000001');
    const [r3] = await push(a1.accessToken, saleOp('A1-000002'));
    expect(r3?.numero).toBe('A1-000002');
  });

  it('un numéro déjà pris ou au mauvais préfixe : la vente est gardée, avec le numéro suivant libre', async () => {
    const a1 = await login('622000222', install(1));
    const [taken] = await push(a1.accessToken, saleOp('A1-000001'));
    expect(taken?.statut).toMatch(/APPLIQUEE|A_VERIFIER/);
    expect(taken?.numero).toBe('A1-000003');
    const [foreign] = await push(a1.accessToken, saleOp('A2-000050'));
    expect(foreign?.statut).toMatch(/APPLIQUEE|A_VERIFIER/);
    expect(foreign?.numero).toBe('A1-000004');
  });

  it('une vente sans numéro reçoit le suivant de son appareil, jamais « W- »', async () => {
    const a2 = await login('622000222', install(2));
    const [r] = await push(a2.accessToken, saleOp());
    expect(r?.numero).toBe('A2-000002');
  });

  it('le numéro ne dépend pas du vendeur, seulement de l’appareil de la session', async () => {
    const other = await login('622000333', install(2));
    const [r] = await push(other.accessToken, saleOp('A2-000003'));
    expect(r?.numero).toBe('A2-000003');
    const sale = await prisma.sale.findFirst({
      where: { numero: 'A2-000003' },
    });
    expect(sale?.deviceId).toBe(other.user.deviceId);
  });

  it('le pull donne à l’appareil son code et son dernier numéro (compteur local)', async () => {
    const a1 = await login('622000222', install(1));
    const pull = data<{ appareil: { code: string; dernierNumero: number } }>(
      await request(server)
        .get('/api/v1/sync/pull')
        .set(auth(a1.accessToken))
        .expect(200),
    );
    expect(pull.appareil).toMatchObject({ code: 'A1', dernierNumero: 4 });
  });

  it('une réinstallation (nouvel identifiant) est un nouvel appareil', async () => {
    const fresh = await login('622000222', install(7));
    expect(fresh.user.deviceCode).toBe('A3');
  });

  it('retirer un appareil coupe ses sessions aussitôt, refuse la connexion, puis la réactivation rouvre', async () => {
    const session = await login('622000444', install(21));
    const code = session.user.deviceCode;
    await request(server)
      .get('/api/v1/auth/me')
      .set(auth(session.accessToken))
      .expect(200);

    await request(server)
      .patch(`/api/v1/devices/${session.user.deviceId}`)
      .set(auth(admin))
      .send({ actif: false })
      .expect(200);

    // Le jeton d'accès (encore valable 15 min) ne marche plus, sans attendre.
    const cut = await request(server)
      .get('/api/v1/auth/me')
      .set(auth(session.accessToken))
      .expect(401);
    expect((cut.body as Envelope<unknown>).error?.code).toBe('DEVICE_REVOKED');
    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session.refreshToken })
      .expect(401);

    const refused = await loginRaw('622000444', install(21)).expect(403);
    const body = refused.body as Envelope<unknown>;
    expect(body.error?.code).toBe('DEVICE_REVOKED');
    expect(body.error?.message).toContain('retiré');

    // Les autres appareils ne sont pas touchés.
    const other = await login('622000444', install(22));
    await request(server)
      .get('/api/v1/auth/me')
      .set(auth(other.accessToken))
      .expect(200);

    await request(server)
      .patch(`/api/v1/devices/${session.user.deviceId}`)
      .set(auth(admin))
      .send({ actif: true })
      .expect(200);
    const back = await login('622000444', install(21), true);
    expect(back.user.deviceCode).toBe(code);
  });

  it('une session ouverte avant les appareils se rattache sans reconnexion', async () => {
    const old = await login('622000333');
    expect(old.user.deviceId).toBeNull();
    const res = data<{ accessToken: string; user: Session['user'] }>(
      await request(server)
        .post('/api/v1/auth/attach-device')
        .set(auth(old.accessToken))
        .send({ installationId: install(1) })
        .expect(200),
    );
    expect(res.user.deviceCode).toBe('A1');
    const pull = data<{ appareil: { code: string } }>(
      await request(server)
        .get('/api/v1/sync/pull')
        .set(auth(res.accessToken))
        .expect(200),
    );
    expect(pull.appareil.code).toBe('A1');
    // Le jeton de renouvellement d'origine garde la session et son appareil.
    const renewed = data<Session>(
      await request(server)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: old.refreshToken })
        .expect(200),
    );
    expect(renewed.user.deviceCode).toBe('A1');
  });

  it('« déconnecter les autres » ferme les autres connexions et garde la mienne', async () => {
    const mine = await login('622000555', install(71));
    const other = await login('622000555', install(72));
    await request(server)
      .delete('/api/v1/auth/me/appareils')
      .set(auth(mine.accessToken))
      .expect(204);
    const list = data<{ id: string; courant: boolean }[]>(
      await request(server)
        .get('/api/v1/auth/me/appareils')
        .set(auth(mine.accessToken))
        .expect(200),
    );
    expect(list).toHaveLength(1);
    expect(list[0]?.courant).toBe(true);
    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: other.refreshToken })
      .expect(401);
  });

  it('un identifiant d’installation mal formé est refusé : 400', async () => {
    await loginRaw('622000222', 'court').expect(400);
  });
});
