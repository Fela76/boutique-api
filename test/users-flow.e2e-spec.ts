/**
 * F-02 : parcours complet, de bout en bout, sur une vraie base PostgreSQL.
 * L'admin se connecte, change son mot de passe, crée un vendeur ; le vendeur
 * se connecte, doit changer son mot de passe, et n'a pas accès aux
 * utilisateurs. Jamais sur Neon : la base est vidée au démarrage.
 *
 *   docker compose -f docker-compose.dev.yml up -d
 *   npx prisma migrate deploy && npm run test:e2e
 */
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const ADMIN_ID = '622000088';
const ADMIN_PROVISOIRE = 'provisoire1';
const ADMIN_DEFINITIF = 'definitif2';
const VENDEUR_ID = '622000077';
const VENDEUR_PROVISOIRE = 'vendeur-prov1';
const VENDEUR_DEFINITIF = 'vendeur-def2';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { statusCode: number; code?: string };
}

interface LoginData {
  accessToken: string;
  user: { role: string; mustChangePassword: boolean };
}

describe('Parcours administrateur et vendeur (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  // Gardés pour le test suivant : la connexion est limitée à 5 essais par minute.
  let adminToken = '';
  let vendeurToken = '';

  async function login(identifiant: string, motDePasse: string) {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse })
      .expect(200);
    return (res.body as Envelope<LoginData>).data;
  }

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
    const boutique = await prisma.boutique.create({ data: { nom: 'Test' } });
    await prisma.user.create({
      data: {
        boutiqueId: boutique.id,
        nom: 'Admin',
        identifiant: ADMIN_ID,
        passwordHash: await bcrypt.hash(ADMIN_PROVISOIRE, 4),
        role: 'ADMIN',
        doitChangerMdp: true,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("l'admin change son mot de passe, crée un vendeur, le vendeur se connecte", async () => {
    const first = await login(ADMIN_ID, ADMIN_PROVISOIRE);
    expect(first.user.role).toBe('ADMIN');
    expect(first.user.mustChangePassword).toBe(true);

    const changed = await request(server)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({
        motDePasseActuel: ADMIN_PROVISOIRE,
        nouveauMotDePasse: ADMIN_DEFINITIF,
      })
      .expect(200);
    adminToken = (changed.body as Envelope<LoginData>).data.accessToken;

    const created = await request(server)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nom: 'Vendeur Test',
        identifiant: VENDEUR_ID,
        motDePasseProvisoire: VENDEUR_PROVISOIRE,
        role: 'VENDEUR',
      })
      .expect(201);
    const body = (created.body as Envelope<Record<string, unknown>>).data;
    expect(body.role).toBe('VENDEUR');
    expect(body.doitChangerMdp).toBe(true);
    expect(body).not.toHaveProperty('passwordHash');

    await request(server)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nom: 'Doublon',
        identifiant: VENDEUR_ID,
        motDePasseProvisoire: VENDEUR_PROVISOIRE,
        role: 'VENDEUR',
      })
      .expect(409);

    const vendeur = await login(VENDEUR_ID, VENDEUR_PROVISOIRE);
    expect(vendeur.user.role).toBe('VENDEUR');
    expect(vendeur.user.mustChangePassword).toBe(true);

    const blocked = await request(server)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${vendeur.accessToken}`)
      .expect(403);
    expect((blocked.body as Envelope<null>).error?.code).toBe(
      'MUST_CHANGE_PASSWORD',
    );

    const vendeurChanged = await request(server)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${vendeur.accessToken}`)
      .send({
        motDePasseActuel: VENDEUR_PROVISOIRE,
        nouveauMotDePasse: VENDEUR_DEFINITIF,
      })
      .expect(200);
    vendeurToken = (vendeurChanged.body as Envelope<LoginData>).data
      .accessToken;

    // Le vendeur n'a pas la permission de gérer les utilisateurs.
    await request(server)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .expect(403);

    // Il peut se reconnecter avec son nouveau mot de passe, sans changement imposé.
    const again = await login(VENDEUR_ID, VENDEUR_DEFINITIF);
    expect(again.user.mustChangePassword).toBe(false);
  });

  it('un compte désactivé : la session en cours le sait, la connexion dit pourquoi', async () => {
    const vendeurId = (
      await prisma.user.findUniqueOrThrow({
        where: { identifiant: VENDEUR_ID },
      })
    ).id;

    await request(server)
      .patch(`/api/v1/users/${vendeurId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actif: false })
      .expect(200);

    // Son jeton est encore valide quelques minutes : /auth/me dit tout de suite que le compte est coupé.
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .expect(401);
    expect((me.body as Envelope<null>).error?.code).toBe('ACCOUNT_DISABLED');

    // À la connexion : le bon mot de passe reçoit le motif, un mauvais ne révèle rien.
    const refused = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant: VENDEUR_ID, motDePasse: VENDEUR_DEFINITIF })
      .expect(403);
    expect((refused.body as Envelope<null>).error?.code).toBe(
      'ACCOUNT_DISABLED',
    );
    const wrong = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant: VENDEUR_ID, motDePasse: 'mauvais-mdp' })
      .expect(401);
    expect((wrong.body as Envelope<null>).error?.code).not.toBe(
      'ACCOUNT_DISABLED',
    );
  });
});
