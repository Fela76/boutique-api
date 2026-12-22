/**
 * Parcours de connexion de bout en bout, sur une vraie base PostgreSQL
 * (docker-compose.dev.yml en local, service PostgreSQL dans l'intégration
 * continue). Jamais sur Neon : la base est vidée à chaque test.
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

const IDENTIFIANT = '622000099';
const MOT_DE_PASSE = 'provisoire1';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { statusCode: number; code?: string };
}

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;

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
        identifiant: IDENTIFIANT,
        passwordHash: await bcrypt.hash(MOT_DE_PASSE, 4),
        role: 'ADMIN',
        doitChangerMdp: true,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health répond sans jeton', async () => {
    const res = await request(server).get('/api/health').expect(200);
    expect((res.body as Envelope<{ database: boolean }>).data.database).toBe(
      true,
    );
  });

  it('refuse une route protégée sans jeton', async () => {
    await request(server).get('/api/v1/users').expect(401);
  });

  it('impose le changement du mot de passe provisoire', async () => {
    const login = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant: IDENTIFIANT, motDePasse: MOT_DE_PASSE })
      .expect(200);
    const { accessToken } = (login.body as Envelope<{ accessToken: string }>)
      .data;

    const blocked = await request(server)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect((blocked.body as Envelope<null>).error?.code).toBe(
      'MUST_CHANGE_PASSWORD',
    );

    await request(server)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ motDePasseActuel: MOT_DE_PASSE, nouveauMotDePasse: MOT_DE_PASSE })
      .expect(400);

    const changed = await request(server)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ motDePasseActuel: MOT_DE_PASSE, nouveauMotDePasse: 'definitif2' })
      .expect(200);
    const fresh = (changed.body as Envelope<{ accessToken: string }>).data
      .accessToken;

    await request(server)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${fresh}`)
      .expect(200);
  });
});
