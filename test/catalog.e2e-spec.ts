/**
 * C-07 : le catalogue que l'appareil copie pour travailler sans Internet, de bout
 * en bout, sur une vraie base PostgreSQL. Jamais sur Neon ni sur la base de
 * développement : la base est vidée au démarrage.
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
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { page: number; limit: number; total: number; totalPages: number };
}

interface CatalogItem {
  id: string;
  nom: string;
  unitId: string;
  prixVente: number;
  prixAchat?: number;
  coutRevient?: number;
  stock: number;
  codeBarres: string | null;
  conditionnements: {
    id: string;
    nom: string;
    quantiteBase: number;
    prixVente: number | null;
    codeBarres: string | null;
  }[];
}

describe('Catalogue pour l’appareil (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const id = (n: number) =>
    `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const catalog = (query = '', token = admin) =>
    request(server).get(`/api/v1/products/catalog${query}`).set(auth(token));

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
    const boutiqueId = boutique.id;
    const autre = await prisma.boutique.create({
      data: { nom: 'Autre boutique' },
    });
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
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    const otherUnit = '00000000-0000-4000-8000-0000000000b1';
    await prisma.unit.create({
      data: {
        id: otherUnit,
        boutiqueId: autre.id,
        code: 'PIECE',
        nom: 'pièce',
      },
    });

    // 5 produits actifs, 1 désactivé, 1 d'une autre boutique.
    for (let n = 1; n <= 5; n += 1) {
      await prisma.product.create({
        data: {
          id: id(n),
          boutiqueId,
          unitId,
          nom: `Produit ${n}`,
          prixVente: BigInt(1000 * n),
          prixAchat: BigInt(700 * n),
          coutRevient: BigInt(650 * n),
          codeBarres: `60000000000${n}0`,
        },
      });
    }
    await prisma.product.create({
      data: {
        id: id(6),
        boutiqueId,
        unitId,
        nom: 'Désactivé',
        prixVente: 1n,
        actif: false,
      },
    });
    await prisma.product.create({
      data: {
        id: id(7),
        boutiqueId: autre.id,
        unitId: otherUnit,
        nom: 'Autre boutique',
        prixVente: 1n,
      },
    });
    await prisma.productStock.create({
      data: { productId: id(1), boutiqueId, quantite: 34 },
    });
    await prisma.productPackaging.createMany({
      data: [
        {
          id: '00000000-0000-4000-8000-0000000003e1',
          boutiqueId,
          productId: id(1),
          nom: 'Carton',
          quantiteBase: 24,
          prixVente: 58000n,
          codeBarres: '6009999999990',
        },
        {
          id: '00000000-0000-4000-8000-0000000003e2',
          boutiqueId,
          productId: id(1),
          nom: 'Pack',
          quantiteBase: 6,
          prixVente: null,
          prixMin: null,
          prixGros: null,
          prixMinGros: null,
        },
        {
          id: '00000000-0000-4000-8000-0000000003e3',
          boutiqueId,
          productId: id(1),
          nom: 'Ancien',
          quantiteBase: 12,
          actif: false,
        },
      ],
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse sans jeton', async () => {
    await request(server).get('/api/v1/products/catalog').expect(401);
  });

  it('renvoie les produits actifs de la boutique seulement, avec stock et conditionnements actifs', async () => {
    const res = await catalog().expect(200);
    const body = res.body as Envelope<CatalogItem[]>;

    expect(body.meta).toMatchObject({
      page: 1,
      limit: 500,
      total: 5,
      totalPages: 1,
    });
    expect(body.data.map((item) => item.nom).sort()).toEqual([
      'Produit 1',
      'Produit 2',
      'Produit 3',
      'Produit 4',
      'Produit 5',
    ]);
    const first = body.data.find((item) => item.id === id(1));
    expect(first).toMatchObject({
      stock: 34,
      prixVente: 1000,
      prixMin: null,
      prixGros: null,
      prixMinGros: null,
      codeBarres: '6000000000010',
      unitId,
    });
    // Du plus petit au plus grand ; le conditionnement désactivé n'y est pas.
    expect(first?.conditionnements).toEqual([
      {
        id: '00000000-0000-4000-8000-0000000003e2',
        nom: 'Pack',
        quantiteBase: 6,
        prixVente: null,
        prixMin: null,
        prixGros: null,
        prixMinGros: null,
        codeBarres: null,
      },
      {
        id: '00000000-0000-4000-8000-0000000003e1',
        nom: 'Carton',
        quantiteBase: 24,
        prixVente: 58000,
        prixMin: null,
        prixGros: null,
        prixMinGros: null,
        codeBarres: '6009999999990',
      },
    ]);
    expect(body.data.find((item) => item.id === id(2))?.stock).toBe(0);
  });

  it("l'admin reçoit les coûts, le vendeur jamais (SYN-04)", async () => {
    const forAdmin = (await catalog().expect(200)).body as Envelope<
      CatalogItem[]
    >;
    const forSeller = (await catalog('', vendeur).expect(200)).body as Envelope<
      CatalogItem[]
    >;

    expect(forAdmin.data.find((item) => item.id === id(2))).toMatchObject({
      prixAchat: 1400,
      coutRevient: 1300,
    });
    for (const item of forSeller.data) {
      expect(item).not.toHaveProperty('prixAchat');
      expect(item).not.toHaveProperty('coutRevient');
      expect(item.prixVente).toBeGreaterThan(0);
    }
    expect(JSON.stringify(forSeller)).not.toContain('1400');
  });

  it('découpe en pages, sans oubli ni doublon', async () => {
    const seen: string[] = [];
    for (const page of [1, 2, 3]) {
      const res = await catalog(`?page=${page}&limit=2`).expect(200);
      const body = res.body as Envelope<CatalogItem[]>;
      expect(body.meta).toMatchObject({ total: 5, totalPages: 3, limit: 2 });
      seen.push(...body.data.map((item) => item.id));
    }

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('une page au-delà de la dernière est vide', async () => {
    const res = await catalog('?page=9&limit=2').expect(200);

    expect((res.body as Envelope<CatalogItem[]>).data).toEqual([]);
  });

  it('valide la pagination : 500 au plus par page', async () => {
    await catalog('?limit=501').expect(400);
    await catalog('?limit=0').expect(400);
    await catalog('?page=0').expect(400);
    await catalog('?page=abc').expect(400);
    await catalog('?limit=500').expect(200);
  });

  it("« catalog » n'est pas pris pour un identifiant de produit", async () => {
    await catalog().expect(200);
    await request(server)
      .get('/api/v1/products/pas-un-uuid')
      .set(auth(admin))
      .expect(400);
  });
});
