/**
 * Achat dont la marchandise est déjà là, fournisseur retenu et prix d'achat de départ.
 * Stock et argent : sur une vraie base PostgreSQL de test, vidée au démarrage.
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
const ADMIN_ID = '622000111';

interface Envelope<T> {
  success: boolean;
  data: T;
}

describe('Achat déjà arrivé (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let token = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const LAIT = '00000000-0000-4000-8000-00000000d001';
  const CARTON = '00000000-0000-4000-8000-00000000e001';
  const SYLLA = '00000000-0000-4000-8000-00000000f001';

  const post = (url: string, body: object) =>
    request(server)
      .post(`/api/v1${url}`)
      .set({ Authorization: `Bearer ${token}` })
      .send(body);
  const product = (id: string) =>
    prisma.product.findUniqueOrThrow({ where: { id } });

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
    const { id: boutiqueId } = await prisma.boutique.create({
      data: { nom: 'Test' },
    });
    await prisma.user.create({
      data: {
        boutiqueId,
        nom: 'Admin',
        identifiant: ADMIN_ID,
        passwordHash: await bcrypt.hash(MOT_DE_PASSE, 4),
        role: 'ADMIN',
      },
    });
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.supplier.create({
      data: { id: SYLLA, boutiqueId, nom: 'Ets Sylla' },
    });
    await prisma.product.create({
      data: {
        id: LAIT,
        boutiqueId,
        unitId,
        nom: 'Lait',
        prixVente: 18_000n,
      },
    });
    await prisma.productPackaging.create({
      data: {
        id: CARTON,
        boutiqueId,
        productId: LAIT,
        nom: 'Carton',
        quantiteBase: 24,
      },
    });
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant: ADMIN_ID, motDePasse: MOT_DE_PASSE })
      .expect(200);
    token = (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('achète, reçoit et paie en une seule fois ; le fournisseur est retenu', async () => {
    const res = await post('/purchases', {
      supplierId: SYLLA,
      lignes: [
        {
          productId: LAIT,
          packagingId: CARTON,
          nbConditionnements: 5,
          coutConditionnement: 360_000,
          datePeremption: '2030-03-31',
        },
      ],
      paiement: { montant: 1_000_000, moyen: 'ESPECES' },
      reception: { frais: 12_000 },
    }).expect(201);

    expect((res.body as Envelope<object>).data).toMatchObject({
      statutReception: 'RECU',
      statutPaiement: 'PARTIEL',
      resteDu: 800_000,
    });
    const stock = await prisma.productStock.findUniqueOrThrow({
      where: { productId: LAIT },
    });
    expect(Number(stock.quantite.toString())).toBe(120);
    const lait = await product(LAIT);
    // (1 800 000 + 12 000) ÷ 120 = 15 100.
    expect(lait.coutRevient).toBe(15_100n);
    expect(lait.supplierId).toBe(SYLLA);
    expect(lait.datePeremption?.toISOString().slice(0, 10)).toBe('2030-03-31');
  });

  it('sans `reception`, rien n’entre en stock', async () => {
    const res = await post('/purchases', {
      lignes: [
        { productId: LAIT, nbConditionnements: 3, coutConditionnement: 15_000 },
      ],
    }).expect(201);
    expect((res.body as Envelope<object>).data).toMatchObject({
      statutReception: 'EN_ATTENTE',
    });
    // Un achat sans fournisseur n'efface pas le fournisseur habituel.
    expect((await product(LAIT)).supplierId).toBe(SYLLA);
  });

  it('le prix d’achat saisi sert de coût tant que rien n’a été reçu, pas après', async () => {
    const res = await post('/products', {
      nom: 'Savon',
      unitId,
      prixVente: 5_000,
      prixAchat: 4_000,
    }).expect(201);
    const { id } = (res.body as Envelope<{ id: string }>).data;
    expect((await product(id)).coutRevient).toBe(4_000n);

    const patch = (productId: string, prixAchat: number) =>
      request(server)
        .patch(`/api/v1/products/${productId}`)
        .set({ Authorization: `Bearer ${token}` })
        .send({ prixAchat })
        .expect(200);
    await patch(id, 4_200);
    expect((await product(id)).coutRevient).toBe(4_200n);

    await patch(LAIT, 9_999);
    expect((await product(LAIT)).coutRevient).toBe(15_100n);
  });
});
