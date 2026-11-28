/**
 * C-01 : routes des unités, de bout en bout, sur une vraie base PostgreSQL.
 * Jamais sur Neon : la base est vidée au démarrage.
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

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000011';
const VENDEUR_ID = '622000022';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { statusCode: number; code?: string };
}

interface UnitBody {
  id: string;
  code: string;
  nom: string;
  decimale: boolean;
  actif: boolean;
}

describe('Unités (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let adminToken = '';
  let vendeurToken = '';

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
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

    await prisma.userSession.deleteMany();
    await prisma.user.deleteMany();
    await prisma.unit.deleteMany();
    await prisma.expenseCategory.deleteMany();
    await prisma.boutique.deleteMany();
    const boutique = await prisma.boutique.create({ data: { nom: 'Test' } });
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    await prisma.user.createMany({
      data: [
        {
          boutiqueId: boutique.id,
          nom: 'Admin',
          identifiant: ADMIN_ID,
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId: boutique.id,
          nom: 'Vendeur',
          identifiant: VENDEUR_ID,
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    await prisma.unit.create({
      data: {
        id: '00000000-0000-4000-8000-000000000001',
        boutiqueId: boutique.id,
        code: 'KG',
        nom: 'kg',
        decimale: true,
      },
    });
    adminToken = await login(ADMIN_ID);
    vendeurToken = await login(VENDEUR_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse sans jeton', async () => {
    await request(server).get('/api/v1/units').expect(401);
  });

  it('le vendeur lit les unités', async () => {
    const res = await request(server)
      .get('/api/v1/units')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .expect(200);
    const units = (res.body as Envelope<UnitBody[]>).data;
    expect(units.map((u) => u.code)).toEqual(['KG']);
  });

  it('le vendeur ne peut ni créer ni modifier', async () => {
    await request(server)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .send({ nom: 'planche' })
      .expect(403);
    await request(server)
      .patch('/api/v1/units/00000000-0000-4000-8000-000000000001')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .send({ actif: false })
      .expect(403);
  });

  it("l'admin crée, renomme, désactive ; les doublons sont refusés", async () => {
    const created = await request(server)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'Planche', decimale: false })
      .expect(201);
    const unit = (created.body as Envelope<UnitBody>).data;
    expect(unit).toMatchObject({
      code: 'PLANCHE',
      nom: 'Planche',
      actif: true,
    });

    const duplicate = await request(server)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'PLANCHE' })
      .expect(409);
    expect((duplicate.body as Envelope<null>).error?.code).toBe(
      'NAME_ALREADY_USED',
    );

    const renamed = await request(server)
      .patch(`/api/v1/units/${unit.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'Madrier', actif: false })
      .expect(200);
    expect((renamed.body as Envelope<UnitBody>).data).toMatchObject({
      code: 'PLANCHE',
      nom: 'Madrier',
      actif: false,
    });
  });

  it('valide les entrées', async () => {
    await request(server)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: '' })
      .expect(400);
    await request(server)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'x', champInconnu: 1 })
      .expect(400);
    await request(server)
      .patch('/api/v1/units/pas-un-uuid')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actif: true })
      .expect(400);
  });
});
