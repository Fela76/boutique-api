/**
 * C-03 : routes des produits, de bout en bout, sur une vraie base PostgreSQL.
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
const ADMIN_ID = '622000055';
const VENDEUR_ID = '622000066';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total?: number };
  error?: {
    statusCode: number;
    code?: string;
    details?: Record<string, unknown>;
  };
}

interface ProductBody {
  id: string;
  nom: string;
  prixVente: number;
  prixAchat?: number;
  coutRevient?: number;
  stock: number;
  etatStock: string;
  actif: boolean;
  codeBarres: string | null;
  unite: { nom: string; decimale: boolean };
}

describe('Produits (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let pieceId = '';
  let kgId = '';
  let categoryId = '';
  let supplierId = '';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  async function create(body: Record<string, unknown>): Promise<ProductBody> {
    const res = await request(server)
      .post('/api/v1/products')
      .set(auth(admin))
      .send({ unitId: pieceId, prixVente: 1000, ...body })
      .expect(201);
    return (res.body as Envelope<ProductBody>).data;
  }

  async function names(query: string): Promise<string[]> {
    const res = await request(server)
      .get(`/api/v1/products?${query}`)
      .set(auth(admin))
      .expect(200);
    return (res.body as Envelope<ProductBody[]>).data.map((p) => p.nom);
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
    boutiqueId = boutique.id;
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    await prisma.user.createMany({
      data: [
        {
          boutiqueId,
          nom: 'Admin',
          identifiant: ADMIN_ID,
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId,
          nom: 'Vendeur',
          identifiant: VENDEUR_ID,
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    pieceId = '00000000-0000-4000-8000-0000000000a1';
    kgId = '00000000-0000-4000-8000-0000000000a2';
    categoryId = '00000000-0000-4000-8000-0000000000c1';
    supplierId = '00000000-0000-4000-8000-0000000000d1';
    await prisma.unit.createMany({
      data: [
        { id: pieceId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
      ],
    });
    await prisma.category.create({
      data: { id: categoryId, boutiqueId, nom: 'Hygiène' },
    });
    await prisma.supplier.create({
      data: { id: supplierId, boutiqueId, nom: 'Grossiste Diallo' },
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse sans jeton, et le vendeur ne peut pas écrire', async () => {
    await request(server).get('/api/v1/products').expect(401);
    await request(server)
      .post('/api/v1/products')
      .set(auth(vendeur))
      .send({ nom: 'Savon', unitId: pieceId, prixVente: 1000 })
      .expect(403);
  });

  it("crée un produit : l'admin voit les coûts, le vendeur non, l'historique démarre", async () => {
    const savon = await create({
      nom: 'Savon Lux 125 g',
      prixVente: 2500,
      prixAchat: 1800,
      seuilAlerte: 5,
      categoryId,
      supplierId,
      codeBarres: '6001234567890',
      datePeremption: '2027-03-31',
    });
    expect(savon).toMatchObject({
      prixVente: 2500,
      prixAchat: 1800,
      coutRevient: 1800,
      actif: true,
    });

    const asSeller = await request(server)
      .get(`/api/v1/products/${savon.id}`)
      .set(auth(vendeur))
      .expect(200);
    const seen = (asSeller.body as Envelope<ProductBody>).data;
    expect(seen.prixVente).toBe(2500);
    expect(seen).not.toHaveProperty('prixAchat');
    expect(seen).not.toHaveProperty('coutRevient');

    const history = await prisma.productPriceHistory.findMany({
      where: { productId: savon.id },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ prixVente: 2500n, prixAchat: 1800n });
  });

  it('refuse un code-barres déjà porté par un produit actif, avec son identifiant', async () => {
    const owner = await prisma.product.findFirstOrThrow({
      where: { codeBarres: '6001234567890' },
    });
    const res = await request(server)
      .post('/api/v1/products')
      .set(auth(admin))
      .send({
        nom: 'Doublon',
        unitId: pieceId,
        prixVente: 1,
        codeBarres: '6001234567890',
      })
      .expect(409);
    const body = res.body as Envelope<null>;
    expect(body.error?.code).toBe('BARCODE_ALREADY_USED');
    expect(body.error?.details).toEqual({ productId: owner.id });
  });

  it("un changement de prix s'ajoute à l'historique, un renommage non", async () => {
    const owner = await prisma.product.findFirstOrThrow({
      where: { codeBarres: '6001234567890' },
    });
    await request(server)
      .patch(`/api/v1/products/${owner.id}`)
      .set(auth(admin))
      .send({ prixVente: 2700 })
      .expect(200);
    await request(server)
      .patch(`/api/v1/products/${owner.id}`)
      .set(auth(admin))
      .send({ nom: 'Savon Lux 125 g (promo)' })
      .expect(200);

    const history = await prisma.productPriceHistory.findMany({
      where: { productId: owner.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((h) => h.prixVente)).toEqual([2500n, 2700n]);
    const product = await prisma.product.findFirstOrThrow({
      where: { id: owner.id },
    });
    expect(product.version).toBe(3);
  });

  it('RG-17 : refuse un seuil décimal sur une unité entière, pas sur un kg', async () => {
    const res = await request(server)
      .post('/api/v1/products')
      .set(auth(admin))
      .send({ nom: 'Riz', unitId: pieceId, prixVente: 1000, seuilAlerte: 2.5 })
      .expect(422);
    const body = res.body as Envelope<null>;
    expect(body.error?.code).toBe('DECIMAL_NOT_ALLOWED');
    expect(body.error?.details).toEqual({ unit: 'pièce' });

    const riz = await create({
      nom: 'Riz en vrac',
      unitId: kgId,
      seuilAlerte: 2.5,
    });
    expect(riz.unite).toMatchObject({ nom: 'kg', decimale: true });
  });

  it('by-barcode trouve le produit, ou le produit d’un conditionnement', async () => {
    const owner = await prisma.product.findFirstOrThrow({
      where: { codeBarres: '6001234567890' },
    });
    await prisma.productPackaging.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000e1',
        boutiqueId,
        productId: owner.id,
        nom: 'Carton',
        quantiteBase: 24,
        prixVente: 55000n,
        codeBarres: '6009999999990',
      },
    });

    const direct = await request(server)
      .get('/api/v1/products/by-barcode/6001234567890')
      .set(auth(vendeur))
      .expect(200);
    expect(
      (direct.body as Envelope<{ conditionnement: unknown }>).data
        .conditionnement,
    ).toBeNull();

    const carton = await request(server)
      .get('/api/v1/products/by-barcode/6009999999990')
      .set(auth(vendeur))
      .expect(200);
    const data = (
      carton.body as Envelope<{
        produit: ProductBody;
        conditionnement: {
          nom: string;
          quantiteBase: number;
          prixVente: number;
        };
      }>
    ).data;
    expect(data.produit.id).toBe(owner.id);
    expect(data.conditionnement).toMatchObject({
      nom: 'Carton',
      quantiteBase: 24,
      prixVente: 55000,
    });

    await request(server)
      .get('/api/v1/products/by-barcode/0000000')
      .set(auth(vendeur))
      .expect(404);

    // RG-15 : le code d'un conditionnement actif est pris pour tout le monde.
    const res = await request(server)
      .post('/api/v1/products')
      .set(auth(admin))
      .send({
        nom: 'Autre',
        unitId: pieceId,
        prixVente: 1,
        codeBarres: '6009999999990',
      })
      .expect(409);
    expect((res.body as Envelope<null>).error?.code).toBe(
      'BARCODE_ALREADY_USED',
    );
  });

  it('filtre la liste : recherche, catégorie, fournisseur, actif, tri, pagination', async () => {
    await create({ nom: 'Eau minérale 1,5 l', prixVente: 4000 });
    const old = await create({ nom: 'Ancien article', prixVente: 100 });
    await request(server)
      .patch(`/api/v1/products/${old.id}`)
      .set(auth(admin))
      .send({ actif: false })
      .expect(200);

    expect(await names('search=lux')).toEqual(['Savon Lux 125 g (promo)']);
    expect(await names('search=6009999999990')).toEqual([
      'Savon Lux 125 g (promo)',
    ]);
    expect(await names(`categoryId=${categoryId}`)).toEqual([
      'Savon Lux 125 g (promo)',
    ]);
    expect(await names(`supplierId=${supplierId}`)).toEqual([
      'Savon Lux 125 g (promo)',
    ]);
    expect(await names('sansFournisseur=true')).toEqual([
      'Ancien article',
      'Eau minérale 1,5 l',
      'Riz en vrac',
    ]);
    expect(await names('actif=false')).toEqual(['Ancien article']);
    expect(await names('actif=true&sansFournisseur=true')).toEqual([
      'Eau minérale 1,5 l',
      'Riz en vrac',
    ]);
    expect(await names('actif=true&sortBy=prixVente&sortOrder=desc')).toEqual([
      'Eau minérale 1,5 l',
      'Savon Lux 125 g (promo)',
      'Riz en vrac',
    ]);

    const page = await request(server)
      .get('/api/v1/products?actif=true&limit=2&page=2')
      .set(auth(admin))
      .expect(200);
    const body = page.body as Envelope<ProductBody[]>;
    expect(body.data).toHaveLength(1);
    expect(body.meta).toMatchObject({ total: 3, page: 2, limit: 2 });
  });

  it("filtre par état du stock, selon le seuil d'alerte de chaque produit", async () => {
    const states: [string, number, number][] = [
      ['Stock A épuisé', 5, 0],
      ['Stock B faible', 5, 3],
      ['Stock C normal', 5, 10],
      ['Stock D négatif', 5, -1],
    ];
    for (const [nom, seuilAlerte, quantite] of states) {
      const product = await create({ nom, seuilAlerte });
      await prisma.productStock.create({
        data: { productId: product.id, boutiqueId, quantite },
      });
    }
    const only = async (etat: string) =>
      (await names(`etatStock=${etat}&search=Stock`)).filter((n) =>
        n.startsWith('Stock'),
      );

    expect(await only('EPUISE')).toEqual(['Stock A épuisé']);
    expect(await only('FAIBLE')).toEqual(['Stock B faible']);
    expect(await only('NORMAL')).toEqual(['Stock C normal']);
    expect(await only('NEGATIF')).toEqual(['Stock D négatif']);

    // Un produit sans ligne de stock compte comme épuisé.
    expect(await names('etatStock=EPUISE&search=Eau')).toEqual([
      'Eau minérale 1,5 l',
    ]);
    const res = await request(server)
      .get('/api/v1/products?search=Stock B')
      .set(auth(admin))
      .expect(200);
    expect((res.body as Envelope<ProductBody[]>).data[0]).toMatchObject({
      stock: 3,
      etatStock: 'FAIBLE',
    });
  });

  it('valide les entrées', async () => {
    const post = (body: Record<string, unknown>) =>
      request(server).post('/api/v1/products').set(auth(admin)).send(body);
    await post({ nom: 'x', unitId: pieceId, prixVente: 1 }).expect(400);
    await post({ nom: 'Bon nom', unitId: pieceId, prixVente: -5 }).expect(400);
    await post({ nom: 'Bon nom', unitId: pieceId, prixVente: 1.5 }).expect(400);
    await post({ nom: 'Bon nom', unitId: 'pas-un-uuid', prixVente: 1 }).expect(
      400,
    );
    await post({
      nom: 'Bon nom',
      unitId: pieceId,
      prixVente: 1,
      champInconnu: 1,
    }).expect(400);
    await post({
      nom: 'Bon nom',
      unitId: '00000000-0000-4000-8000-00000000ffff',
      prixVente: 1,
    }).expect(400);
    await request(server)
      .get('/api/v1/products?sortBy=prixAchat')
      .set(auth(admin))
      .expect(400);
    await request(server)
      .get('/api/v1/products/00000000-0000-4000-8000-00000000ffff')
      .set(auth(admin))
      .expect(404);
  });
});
