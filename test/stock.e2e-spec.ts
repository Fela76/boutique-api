/**
 * S-01 : le grand livre du stock et ses lectures, de bout en bout, sur une vraie
 * base PostgreSQL. Jamais sur Neon ni sur la base de développement : la base est
 * vidée au démarrage.
 *
 *   docker compose -f docker-compose.dev.yml up -d
 *   npx prisma migrate deploy && npm run test:e2e
 */
import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StockLedger } from '../src/modules/stock/stock-ledger';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';
const DAY_MS = 24 * 60 * 60 * 1000;

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { page: number; limit: number; total: number; totalPages: number };
}

interface StockItem {
  productId: string;
  nom: string;
  stock: number;
  etat: string;
  valeur: number;
  bientotPerime: boolean;
  datePeremption: string | null;
  categorie: { nom: string } | null;
  conditionnements: { nom: string; quantiteBase: number }[];
}

interface Summary {
  valeurTotale: number;
  produits: number;
  etats: { normal: number; faible: number; epuise: number; negatif: number };
  bientotPerimes: number;
  parCategorie: { nom: string; produits: number; valeur: number }[];
}

describe('Stock — grand livre et lectures (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: StockLedger;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const kgId = '00000000-0000-4000-8000-0000000000a2';
  const hygiene = '00000000-0000-4000-8000-0000000000c1';
  const alimentaire = '00000000-0000-4000-8000-0000000000c2';
  const id = (n: number) =>
    `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
  const [SAVON, RIZ, SUCRE, LAIT, YAOURT, ANCIEN, AUTRE, NEUF] = [
    id(1),
    id(2),
    id(3),
    id(4),
    id(5),
    id(6),
    id(7),
    id(8),
  ];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  /** Un mouvement, dans sa propre transaction, comme le ferait un service. */
  function move(productId: string, quantite: number, boutique = boutiqueId) {
    return prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId: boutique,
        productId,
        type: quantite > 0 ? 'RECEPTION' : 'CORRECTION',
        ...(quantite < 0 ? { motif: 'COMPTAGE' as const } : {}),
        quantite,
        userId: adminUserId,
        occurredAt: new Date(),
      }),
    );
  }

  async function movementsSum(productId: string): Promise<number> {
    const rows = await prisma.$queryRaw<{ total: string | null }[]>`
      SELECT COALESCE(SUM("quantite"), 0)::text AS total
      FROM "stock_movements" WHERE "product_id" = ${productId}::uuid`;
    return Number(rows[0]?.total ?? 0);
  }

  async function cachedStock(productId: string): Promise<number> {
    const row = await prisma.productStock.findUnique({ where: { productId } });
    return row === null ? 0 : Number(row.quantite.toString());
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
    ledger = app.get(StockLedger);
    server = app.getHttpServer() as App;

    await resetDatabase(prisma);
    const boutique = await prisma.boutique.create({ data: { nom: 'Test' } });
    boutiqueId = boutique.id;
    const autre = await prisma.boutique.create({ data: { nom: 'Autre' } });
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
    adminUserId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: ADMIN_ID },
      })
    ).id;
    await prisma.unit.createMany({
      data: [
        { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
        {
          id: '00000000-0000-4000-8000-0000000000b1',
          boutiqueId: autre.id,
          code: 'PIECE',
          nom: 'pièce',
        },
      ],
    });
    await prisma.category.createMany({
      data: [
        { id: hygiene, boutiqueId, nom: 'Hygiène' },
        { id: alimentaire, boutiqueId, nom: 'Alimentaire' },
      ],
    });

    const soon = new Date(Date.now() + 10 * DAY_MS);
    const product = (
      pid: string,
      nom: string,
      extra: Record<string, unknown> = {},
    ) =>
      prisma.product.create({
        data: {
          id: pid,
          boutiqueId,
          unitId,
          nom,
          prixVente: 2000n,
          coutRevient: 1000n,
          seuilAlerte: 5,
          ...extra,
        },
      });
    await product(SAVON, 'Savon Lux', { categoryId: hygiene });
    await product(RIZ, 'Riz en vrac', {
      categoryId: alimentaire,
      unitId: kgId,
      coutRevient: 500n,
      seuilAlerte: 10,
    });
    await product(SUCRE, 'Sucre', { coutRevient: 800n });
    await product(LAIT, 'Lait', { coutRevient: 2000n });
    await product(YAOURT, 'Yaourt', {
      categoryId: alimentaire,
      coutRevient: 300n,
      datePeremption: soon,
    });
    await product(ANCIEN, 'Ancien produit', { actif: false });
    await product(NEUF, 'Produit neuf');
    await prisma.productPackaging.create({
      data: {
        id: '00000000-0000-4000-8000-0000000004a1',
        boutiqueId,
        productId: SAVON,
        nom: 'Carton',
        quantiteBase: 24,
      },
    });
    await prisma.product.create({
      data: {
        id: AUTRE,
        boutiqueId: autre.id,
        unitId: '00000000-0000-4000-8000-0000000000b1',
        nom: 'Produit voisin',
        prixVente: 1000n,
        coutRevient: 100n,
      },
    });

    await move(SAVON, 34);
    await move(RIZ, 3.5);
    await move(LAIT, -2);
    await move(YAOURT, 12);
    await move(ANCIEN, 5);
    await move(AUTRE, 50, autre.id);

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('StockLedger', () => {
    it('écrit stock avant et après, au coût de revient du produit', async () => {
      const rows = await prisma.stockMovement.findMany({
        where: { productId: SAVON },
      });

      expect(rows).toHaveLength(1);
      expect(Number(rows[0]?.stockAvant.toString())).toBe(0);
      expect(Number(rows[0]?.stockApres.toString())).toBe(34);
      expect(rows[0]?.coutUnitaire).toBe(1000n);
      expect(await cachedStock(SAVON)).toBe(34);
    });

    it('vingt mouvements simultanés sur un produit sans ligne de stock : aucun perdu', async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, () => move(NEUF, 2)),
      );

      expect(results).toHaveLength(20);
      expect(await cachedStock(NEUF)).toBe(40);
      expect(await movementsSum(NEUF)).toBe(40);
    });

    it('la chaîne stock avant → stock après est continue, sans trou ni doublon', async () => {
      const rows = await prisma.stockMovement.findMany({
        where: { productId: NEUF },
        orderBy: { stockAvant: 'asc' },
      });

      expect(rows.map((r) => Number(r.stockAvant.toString()))).toEqual(
        Array.from({ length: 20 }, (_, n) => n * 2),
      );
      rows.forEach((r) => {
        expect(Number(r.stockApres.toString())).toBe(
          Number(r.stockAvant.toString()) + 2,
        );
      });
    });

    it('entrées et sorties mélangées en parallèle : le cache égale la somme des mouvements', async () => {
      const before = await cachedStock(NEUF);
      const moves = [5, -3, 7, -1, 2.5, -0.5, 4, -6, 1, -2, 3, -4];

      await Promise.all(moves.map((q) => move(NEUF, q)));

      const expected = before + moves.reduce((a, b) => a + b, 0);
      expect(await cachedStock(NEUF)).toBe(expected);
      expect(await movementsSum(NEUF)).toBe(expected);
    });

    it('un mouvement dans une transaction qui échoue disparaît avec elle', async () => {
      const before = await cachedStock(SAVON);
      const count = await prisma.stockMovement.count({
        where: { productId: SAVON },
      });

      await expect(
        prisma.$transaction(async (tx) => {
          await ledger.record(tx, {
            boutiqueId,
            productId: SAVON,
            type: 'RECEPTION',
            quantite: 100,
            userId: adminUserId,
            occurredAt: new Date(),
          });
          throw new Error('la vente a échoué plus loin');
        }),
      ).rejects.toThrow('la vente a échoué plus loin');

      expect(await cachedStock(SAVON)).toBe(before);
      expect(
        await prisma.stockMovement.count({ where: { productId: SAVON } }),
      ).toBe(count);
    });

    it('un produit d’une autre boutique est introuvable : rien n’est écrit', async () => {
      await expect(move(AUTRE, 5)).rejects.toThrow(NotFoundException);

      expect(await cachedStock(AUTRE)).toBe(50);
      expect(
        await prisma.stockMovement.count({ where: { productId: AUTRE } }),
      ).toBe(1);
    });

    it('le stock peut devenir négatif', async () => {
      const result = await move(SUCRE, -3);

      expect(result.stockApres).toBe(-3);
      expect(await cachedStock(SUCRE)).toBe(-3);
      await move(SUCRE, 3);
    });
  });

  describe('GET /stock', () => {
    const list = (query = '', token = admin) => get(`/stock${query}`, token);
    const names = async (query: string) =>
      ((await list(query).expect(200)).body as Envelope<StockItem[]>).data.map(
        (item) => item.nom,
      );

    it('exige une session, puis stock.read : le vendeur n’y a pas droit', async () => {
      await request(server).get('/api/v1/stock').expect(401);
      await list('', vendeur).expect(403);
      await get('/stock/summary', vendeur).expect(403);
    });

    it('liste les produits actifs de la boutique, par nom', async () => {
      expect(await names('?limit=100')).toEqual([
        'Lait',
        'Produit neuf',
        'Riz en vrac',
        'Savon Lux',
        'Sucre',
        'Yaourt',
      ]);
    });

    it('donne stock, état, valeur, catégorie et conditionnements', async () => {
      const body = (await list('?search=savon').expect(200)).body as Envelope<
        StockItem[]
      >;

      expect(body.data[0]).toMatchObject({
        productId: SAVON,
        stock: 34,
        etat: 'NORMAL',
        valeur: 34000,
        bientotPerime: false,
        datePeremption: null,
        categorie: { nom: 'Hygiène' },
        conditionnements: [{ nom: 'Carton', quantiteBase: 24 }],
      });
      expect(body.meta).toMatchObject({ page: 1, limit: 20, total: 1 });
    });

    it('les quantités décimales et les états faible, épuisé, négatif', async () => {
      const body = (await list('?limit=100').expect(200)).body as Envelope<
        StockItem[]
      >;
      const byName = (nom: string) => body.data.find((i) => i.nom === nom);

      expect(byName('Riz en vrac')).toMatchObject({
        stock: 3.5,
        etat: 'FAIBLE',
        valeur: 1750,
      });
      expect(byName('Sucre')).toMatchObject({
        stock: 0,
        etat: 'EPUISE',
        valeur: 0,
      });
      expect(byName('Lait')).toMatchObject({
        stock: -2,
        etat: 'NEGATIF',
        valeur: 0,
      });
    });

    it('un produit sans aucun mouvement est à zéro', async () => {
      await prisma.product.create({
        data: {
          id: id(9),
          boutiqueId,
          unitId,
          nom: 'Jamais bougé',
          prixVente: 100n,
        },
      });

      const body = (await list('?search=jamais').expect(200)).body as Envelope<
        StockItem[]
      >;

      expect(body.data[0]).toMatchObject({ stock: 0, etat: 'EPUISE' });
      await prisma.product.delete({ where: { id: id(9) } });
    });

    it('filtre par état du stock', async () => {
      expect(await names('?etatStock=FAIBLE')).toEqual(['Riz en vrac']);
      expect(await names('?etatStock=NEGATIF')).toEqual(['Lait']);
      expect(await names('?etatStock=EPUISE')).toEqual(['Sucre']);
    });

    it('filtre par catégorie et par fournisseur absent', async () => {
      expect(await names(`?categoryId=${alimentaire}`)).toEqual([
        'Riz en vrac',
        'Yaourt',
      ]);
      expect(await names('?sansFournisseur=true&limit=100')).toHaveLength(6);
    });

    it('« bientôt périmé » : stock positif et péremption dans les 30 jours', async () => {
      expect(await names('?bientotPerime=true')).toEqual(['Yaourt']);
      const body = (await list('?search=yaourt').expect(200)).body as Envelope<
        StockItem[]
      >;
      expect(body.data[0]?.bientotPerime).toBe(true);
      expect(body.data[0]?.datePeremption).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('trie par stock, croissant puis décroissant', async () => {
      const asc = await names('?sortBy=stock&sortOrder=asc&limit=3');
      const desc = await names('?sortBy=stock&sortOrder=desc&limit=2');

      expect(asc[0]).toBe('Lait');
      expect(desc).toEqual(['Produit neuf', 'Savon Lux']);
    });

    it('trie du plus récemment ajouté au plus ancien', async () => {
      const recent = await names('?sortBy=createdAt&sortOrder=desc&limit=100');
      const old = await names('?sortBy=createdAt&sortOrder=asc&limit=100');

      expect(recent).toHaveLength(6);
      expect(recent).toEqual([...old].reverse());
    });

    it('pagine sans doublon', async () => {
      const first = await names('?limit=3&page=1');
      const second = await names('?limit=3&page=2');

      expect(first).toHaveLength(3);
      expect(second).toHaveLength(3);
      expect(new Set([...first, ...second]).size).toBe(6);
    });

    it('refuse un tri ou un état inconnus', async () => {
      await list('?sortBy=prix').expect(400);
      await list('?etatStock=BIZARRE').expect(400);
    });
  });

  describe('GET /stock/summary', () => {
    it('donne la valeur totale, par catégorie, et les états', async () => {
      const body = (await get('/stock/summary').expect(200))
        .body as Envelope<Summary>;
      const stockNeuf = await cachedStock(NEUF);

      expect(body.data.produits).toBe(6);
      expect(body.data.valeurTotale).toBe(
        34000 + 1750 + 3600 + stockNeuf * 1000,
      );
      expect(body.data.etats).toEqual({
        normal: 3,
        faible: 1,
        epuise: 1,
        negatif: 1,
      });
      expect(body.data.bientotPerimes).toBe(1);
    });

    it('détaille par catégorie, de la plus chère à la moins chère, sans les produits désactivés', async () => {
      const body = (await get('/stock/summary').expect(200))
        .body as Envelope<Summary>;

      const names = body.data.parCategorie.map((c) => c.nom);
      expect(names).toContain('Hygiène');
      expect(names).toContain('Alimentaire');
      expect(names).toContain('Sans catégorie');

      const hygieneRow = body.data.parCategorie.find(
        (c) => c.nom === 'Hygiène',
      );
      const foodRow = body.data.parCategorie.find(
        (c) => c.nom === 'Alimentaire',
      );
      expect(hygieneRow).toMatchObject({ produits: 1, valeur: 34000 });
      expect(foodRow).toMatchObject({ produits: 2, valeur: 1750 + 3600 });

      const values = body.data.parCategorie.map((c) => c.valeur);
      expect(values).toEqual([...values].sort((a, b) => b - a));
      expect(
        body.data.parCategorie.reduce((total, c) => total + c.valeur, 0),
      ).toBe(body.data.valeurTotale);
    });

    it('la route « summary » n’est pas prise pour autre chose', async () => {
      const res = await get('/stock/summary').expect(200);

      expect((res.body as Envelope<Summary>).data).toHaveProperty(
        'valeurTotale',
      );
    });
  });
});
