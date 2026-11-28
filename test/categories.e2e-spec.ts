/**
 * C-02 : routes des catégories, de bout en bout, sur une vraie base PostgreSQL.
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
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000033';
const VENDEUR_ID = '622000044';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { statusCode: number; code?: string };
}

interface CategoryBody {
  id: string;
  nom: string;
  actif: boolean;
  produits: number;
}

describe('Catégories (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let adminToken = '';
  let vendeurToken = '';
  let existingId = '';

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

    await resetDatabase(prisma);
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
    existingId = '00000000-0000-4000-8000-0000000000c1';
    await prisma.category.create({
      data: { id: existingId, boutiqueId: boutique.id, nom: 'Boissons' },
    });
    adminToken = await login(ADMIN_ID);
    vendeurToken = await login(VENDEUR_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse sans jeton', async () => {
    await request(server).get('/api/v1/categories').expect(401);
  });

  it('le vendeur lit les catégories, avec leur nombre de produits', async () => {
    const res = await request(server)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .expect(200);
    expect((res.body as Envelope<CategoryBody[]>).data).toEqual([
      { id: existingId, nom: 'Boissons', actif: true, produits: 0 },
    ]);
  });

  it('le vendeur ne peut ni créer ni modifier', async () => {
    await request(server)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${vendeurToken}`)
      .send({ nom: 'Divers' })
      .expect(403);
    await request(server)
      .patch(`/api/v1/categories/${existingId}`)
      .set('Authorization', `Bearer ${vendeurToken}`)
      .send({ actif: false })
      .expect(403);
  });

  it("l'admin crée, renomme et désactive ; les doublons sont refusés", async () => {
    const created = await request(server)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'Hygiène et beauté' })
      .expect(201);
    const category = (created.body as Envelope<CategoryBody>).data;
    expect(category).toMatchObject({ nom: 'Hygiène et beauté', actif: true });

    const duplicate = await request(server)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'HYGIENE ET BEAUTE' })
      .expect(409);
    expect((duplicate.body as Envelope<null>).error?.code).toBe(
      'NAME_ALREADY_USED',
    );

    const renamed = await request(server)
      .patch(`/api/v1/categories/${category.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'Hygiène', actif: false })
      .expect(200);
    expect((renamed.body as Envelope<CategoryBody>).data).toMatchObject({
      nom: 'Hygiène',
      actif: false,
    });
  });

  it("une catégorie d'un produit se désactive, le produit la garde", async () => {
    const boutique = await prisma.boutique.findFirstOrThrow();
    const unit = await prisma.unit.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000a1',
        boutiqueId: boutique.id,
        code: 'PIECE',
        nom: 'pièce',
      },
    });
    await prisma.product.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000b1',
        boutiqueId: boutique.id,
        categoryId: existingId,
        unitId: unit.id,
        nom: 'Eau 1,5 l',
        prixVente: 5000n,
      },
    });

    const res = await request(server)
      .patch(`/api/v1/categories/${existingId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actif: false })
      .expect(200);
    expect((res.body as Envelope<CategoryBody>).data).toMatchObject({
      actif: false,
      produits: 1,
    });
    const product = await prisma.product.findFirstOrThrow({
      where: { id: '00000000-0000-4000-8000-0000000000b1' },
    });
    expect(product.categoryId).toBe(existingId);
  });

  it('valide les entrées', async () => {
    await request(server)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: '' })
      .expect(400);
    await request(server)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: 'x', champInconnu: 1 })
      .expect(400);
    await request(server)
      .patch('/api/v1/categories/pas-un-uuid')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actif: true })
      .expect(400);
  });
});
