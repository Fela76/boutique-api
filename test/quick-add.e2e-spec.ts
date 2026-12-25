/**
 * Ajout rapide (ADR 0011) : produit + stock de départ, ajout de stock, « À compléter »,
 * coût inconnu et bénéfice. Stock et argent : base PostgreSQL de test, vidée au démarrage.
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
}
interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}
interface Result {
  productId: string;
  stock: number;
  mouvementId: string | null;
  achatId: string | null;
  coutConnu: boolean;
  aCompleter: boolean;
}
interface ToCompleteItem {
  id: string;
  nom: string;
  raisons: string[];
  ajoutePar: string | null;
}

describe('Ajout rapide (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const LAIT = '00000000-0000-4000-8000-00000000d001';
  const CARTON = '00000000-0000-4000-8000-00000000e001';
  const SYLLA = '00000000-0000-4000-8000-00000000f001';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = (url: string, body: object, token = admin) =>
    request(server).post(`/api/v1${url}`).set(auth(token)).send(body);
  const get = (url: string, token = admin) =>
    request(server).get(`/api/v1${url}`).set(auth(token));
  const quickCreate = (body: object, token = admin) =>
    post('/quick-add/products', { unitId, ...body }, token);
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;
  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );
  const entries = (productId: string) =>
    prisma.stockMovement.findMany({
      where: { productId, type: 'ENTREE' },
      orderBy: { occurredAt: 'asc' },
    });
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
    ({ id: boutiqueId } = await prisma.boutique.create({
      data: { nom: 'Test' },
    }));
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    await prisma.user.create({
      data: {
        boutiqueId,
        nom: 'Mamadou',
        identifiant: ADMIN_ID,
        passwordHash,
        role: 'ADMIN',
      },
    });
    await prisma.user.create({
      data: {
        boutiqueId,
        nom: 'Vendeur 1',
        identifiant: VENDEUR_ID,
        passwordHash,
        role: 'VENDEUR',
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
        nom: 'Lait en boîte',
        prixVente: 18_000n,
        prixAchat: 1_000n,
        coutRevient: 1_000n,
      },
    });
    await prisma.productPackaging.create({
      data: {
        id: CARTON,
        boutiqueId,
        productId: LAIT,
        nom: 'Carton',
        quantiteBase: 12,
      },
    });
    const login = async (identifiant: string): Promise<string> => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ identifiant, motDePasse: MOT_DE_PASSE })
        .expect(200);
      return data<{ accessToken: string }>(res).accessToken;
    };
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('ajouter un produit', () => {
    it('patron avec prix et seuil : le stock est la quantité saisie, coût connu, rien à compléter', async () => {
      const res = await quickCreate({
        nom: 'Savon Omo 250 g',
        quantite: 30,
        prixAchat: 5_000,
        seuilAlerte: 10,
      }).expect(201);
      const result = data<Result>(res);
      expect(result).toMatchObject({
        stock: 30,
        coutConnu: true,
        aCompleter: false,
      });
      expect(await stockOf(result.productId)).toBe(30);
      const [movement] = await entries(result.productId);
      expect(movement).toMatchObject({
        type: 'ENTREE',
        motif: 'STOCK_DE_DEPART',
        id: result.mouvementId,
      });
      expect(Number(movement?.quantite.toString())).toBe(30);
      expect(movement?.stockAvant.toString()).toBe('0');
      expect(movement?.userId).toBeDefined();
      const saved = await product(result.productId);
      expect(saved.coutRevient).toBe(5_000n);
      expect(saved.coutConnu).toBe(true);
    });

    it('sans prix : coût inconnu (pas 0 compté), produit à compléter, avec ses raisons', async () => {
      const res = await quickCreate({ nom: 'Spaghetti 500 g', quantite: 60 });
      expect(res.status).toBe(201);
      const result = data<Result>(res);
      expect(result).toMatchObject({ coutConnu: false, aCompleter: true });
      const saved = await product(result.productId);
      expect(saved).toMatchObject({
        coutRevient: 0n,
        coutConnu: false,
        aCompleter: true,
      });

      const list = data<ToCompleteItem[]>(
        await get('/quick-add/to-complete').expect(200),
      );
      const item = list.find((i) => i.id === result.productId);
      expect(item?.raisons).toEqual(
        expect.arrayContaining(['SANS_PRIX_ACHAT', 'SANS_SEUIL']),
      );
    });

    it('quantité 0 : le produit est créé, aucun mouvement n’est écrit', async () => {
      const res = await quickCreate({ nom: 'Bougies x6', quantite: 0 }).expect(
        201,
      );
      const { productId, mouvementId } = data<Result>(res);
      expect(mouvementId).toBeNull();
      expect(await entries(productId)).toHaveLength(0);
    });

    it('une unité entière refuse 2,5 ; rien n’est créé', async () => {
      const res = await quickCreate({ nom: 'Piles AA', quantite: 2.5 });
      expect(res.status).toBe(422);
      expect(code(res)).toBe('DECIMAL_NOT_ALLOWED');
      expect(await prisma.product.count({ where: { nom: 'Piles AA' } })).toBe(
        0,
      );
    });

    it('un envoi répété avec le même id ne crée ni ne recompte rien', async () => {
      const id = '00000000-0000-4000-8000-00000000aa01';
      const body = {
        id,
        nom: 'Sucre 1 kg',
        quantite: 12,
        prixAchat: 9_000,
        seuilAlerte: 5,
      };
      await quickCreate(body).expect(201);
      const again = await quickCreate(body);
      expect(again.status).toBe(201);
      expect(await stockOf(id)).toBe(12);
      expect(await entries(id)).toHaveLength(1);
    });

    it('un nom déjà pris : PRODUCT_NAME_EXISTS avec le produit ; « créer quand même » passe', async () => {
      const res = await quickCreate({ nom: 'savon omo 250 G', quantite: 1 });
      expect(res.status).toBe(409);
      expect(code(res)).toBe('PRODUCT_NAME_EXISTS');
      const productId = (res.body as ErrorBody).error.details?.['productId'];
      expect(typeof productId).toBe('string');
      await quickCreate({
        nom: 'Savon Omo 250 g',
        quantite: 1,
        ignorerDoublon: true,
      }).expect(201);
    });

    it('un code-barres déjà pris : BARCODE_ALREADY_USED (RG-15)', async () => {
      await quickCreate({
        nom: 'Thé vert',
        quantite: 5,
        codeBarres: '6001234567890',
      }).expect(201);
      const res = await quickCreate({
        nom: 'Thé noir',
        quantite: 5,
        codeBarres: '6001234567890',
      });
      expect(res.status).toBe(409);
      expect(code(res)).toBe('BARCODE_ALREADY_USED');
    });

    it('le seuil proposé par défaut est appliqué aux produits sans seuil', async () => {
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { seuilParDefaut: 6 },
      });
      const res = await quickCreate({
        nom: 'Allumettes',
        quantite: 100,
        prixAchat: 200,
      }).expect(201);
      const { productId, aCompleter } = data<Result>(res);
      expect(Number((await product(productId)).seuilAlerte.toString())).toBe(6);
      expect(aCompleter).toBe(false);
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { seuilParDefaut: 0 },
      });
    });

    it('un ajout est inscrit au journal d’audit', async () => {
      const logs = await prisma.auditLog.findMany({
        where: { boutiqueId, action: 'product.quick-create' },
      });
      expect(logs.length).toBeGreaterThan(3);
      expect(logs[0]?.userId).toBeDefined();
      expect(
        await prisma.auditLog.count({
          where: { boutiqueId, action: 'stock.entree' },
        }),
      ).toBeGreaterThan(0);
    });
  });

  describe('le vendeur', () => {
    it('ajoute un produit sans prix : à compléter, signalé avec son nom', async () => {
      const res = await quickCreate(
        { nom: 'Lait Nido 900 g', quantite: 6, seuilAlerte: 2 },
        vendeur,
      );
      expect(res.status).toBe(201);
      const result = data<Result>(res);
      expect(result).toMatchObject({
        stock: 6,
        coutConnu: false,
        aCompleter: true,
      });
      const list = data<ToCompleteItem[]>(
        await get('/quick-add/to-complete?raison=AJOUT_PAR_VENDEUR'),
      );
      const item = list.find((i) => i.id === result.productId);
      expect(item).toMatchObject({ ajoutePar: 'Vendeur 1' });
    });

    it('le prix d’achat est refusé même envoyé à la main (403), rien n’est créé', async () => {
      const res = await quickCreate(
        { nom: 'Fraude', quantite: 5, prixAchat: 100 },
        vendeur,
      );
      expect(res.status).toBe(403);
      expect(await prisma.product.count({ where: { nom: 'Fraude' } })).toBe(0);
    });

    it('les prix de vente, les minimums et le fournisseur sont refusés (403)', async () => {
      for (const extra of [
        { prixVente: 100 },
        { prixMin: 50 },
        { prixMinGros: 40 },
        { supplierId: SYLLA },
      ]) {
        const res = await quickCreate(
          { nom: 'Interdit', quantite: 1, ...extra },
          vendeur,
        );
        expect(res.status).toBe(403);
      }
    });

    it('n’a pas accès à « À compléter », ni à l’écran Stock', async () => {
      await get('/quick-add/to-complete', vendeur).expect(403);
      await post(`/quick-add/to-complete/${LAIT}/seen`, {}, vendeur).expect(
        403,
      );
      await get('/stock', vendeur).expect(403);
    });

    it('/sync/pull ne montre aucun coût au vendeur, même pour un produit ajouté', async () => {
      const res = await get('/sync/pull', vendeur).expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/prixAchat|coutRevient/);
    });
  });

  describe('ajouter du stock', () => {
    it('patron avec prix : un achat arrivé et payé, coût de revient et origine « ajout rapide »', async () => {
      const before = await stockOf(LAIT);
      const res = await post('/quick-add/stock', {
        productId: LAIT,
        quantite: 5,
        packagingId: CARTON,
        prixUnitaire: 216_000,
        supplierId: SYLLA,
      }).expect(201);
      const result = data<Result>(res);
      expect(result.achatId).not.toBeNull();
      expect(await stockOf(LAIT)).toBe(before + 60);
      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: result.achatId ?? '' },
      });
      expect(purchase).toMatchObject({
        origine: 'AJOUT_RAPIDE',
        statutReception: 'RECU',
        supplierId: SYLLA,
        totalMarchandise: 1_080_000n,
      });
      // 1 080 000 ÷ 60 = 18 000 par boîte.
      expect((await product(LAIT)).coutRevient).toBe(18_000n);
      const payments = await prisma.supplierPayment.findMany({
        where: { purchaseId: purchase.id },
      });
      expect(payments.reduce((sum, p) => sum + p.montant, 0n)).toBe(1_080_000n);
      const list = await get('/purchases').expect(200);
      const row = data<{ id: string; origine: string | null }[]>(list).find(
        (p) => p.id === purchase.id,
      );
      expect(row?.origine).toBe('AJOUT_RAPIDE');
    });

    it('patron sans prix : mouvement « Arrivage », coût inchangé, à compléter', async () => {
      const before = await stockOf(LAIT);
      const cost = (await product(LAIT)).coutRevient;
      const res = await post('/quick-add/stock', {
        productId: LAIT,
        quantite: 2,
        packagingId: CARTON,
      }).expect(201);
      const result = data<Result>(res);
      expect(result).toMatchObject({ achatId: null, aCompleter: true });
      expect(await stockOf(LAIT)).toBe(before + 24);
      const movement = await prisma.stockMovement.findUniqueOrThrow({
        where: { id: result.mouvementId ?? '' },
      });
      expect(movement).toMatchObject({ type: 'ENTREE', motif: 'ARRIVAGE' });
      expect((await product(LAIT)).coutRevient).toBe(cost);
      const list = data<ToCompleteItem[]>(
        await get('/quick-add/to-complete?raison=ARRIVAGE_A_VERIFIER'),
      );
      expect(list.some((i) => i.id === LAIT)).toBe(true);
    });

    it('vendeur : sans prix seulement ; prix et fournisseur refusés (403)', async () => {
      const before = await stockOf(LAIT);
      await post(
        '/quick-add/stock',
        { productId: LAIT, quantite: 3 },
        vendeur,
      ).expect(201);
      expect(await stockOf(LAIT)).toBe(before + 3);
      await post(
        '/quick-add/stock',
        { productId: LAIT, quantite: 3, prixUnitaire: 10 },
        vendeur,
      ).expect(403);
      await post(
        '/quick-add/stock',
        { productId: LAIT, quantite: 3, supplierId: SYLLA },
        vendeur,
      ).expect(403);
      expect(await stockOf(LAIT)).toBe(before + 3);
    });

    it('un envoi répété (même id de mouvement) ne compte qu’une fois', async () => {
      const id = '00000000-0000-4000-8000-00000000bb01';
      const before = await stockOf(LAIT);
      await post('/quick-add/stock', {
        id,
        productId: LAIT,
        quantite: 4,
      }).expect(201);
      await post('/quick-add/stock', {
        id,
        productId: LAIT,
        quantite: 4,
      }).expect(201);
      expect(await stockOf(LAIT)).toBe(before + 4);
    });

    it('un produit inconnu : 404 ; une quantité décimale sur un carton : refusée', async () => {
      await post('/quick-add/stock', {
        productId: '00000000-0000-4000-8000-0000000fffff',
        quantite: 1,
      }).expect(404);
      const res = await post('/quick-add/stock', {
        productId: LAIT,
        quantite: 1.5,
        packagingId: CARTON,
      });
      expect(res.status).toBe(422);
    });
  });

  describe('annulation, pertes et stock', () => {
    it('une entrée s’annule (RG-25) ; elle n’est jamais comptée comme une perte', async () => {
      const created = data<Result>(
        await quickCreate({
          nom: 'Mouchoirs',
          quantite: 20,
          prixAchat: 300,
          seuilAlerte: 5,
        }),
      );
      const reversed = await post(
        `/stock/movements/${created.mouvementId}/reverse`,
        { motif: 'Erreur de saisie' },
      );
      expect(reversed.status).toBe(200);
      expect(await stockOf(created.productId)).toBe(0);
      const report = data<{ pertes: { motifs: unknown[] } | unknown[] }>(
        await get('/reports/stock').expect(200),
      );
      expect(JSON.stringify(report.pertes)).not.toMatch(
        /STOCK_DE_DEPART|ARRIVAGE/,
      );
      const types = (
        await prisma.stockMovement.findMany({
          where: { productId: created.productId },
        })
      ).map((m) => m.type);
      expect(types.sort()).toEqual(['ANNULATION_MOUVEMENT', 'ENTREE']);
    });

    it('les entrées apparaissent dans la liste des mouvements, filtrables par type', async () => {
      const res = await get('/stock/movements?type=ENTREE&limit=100').expect(
        200,
      );
      const items = data<{ type: string; motif: string | null }[]>(res);
      expect(items.length).toBeGreaterThan(3);
      expect(items.every((m) => m.type === 'ENTREE')).toBe(true);
      expect(items.some((m) => m.motif === 'ARRIVAGE')).toBe(true);
      expect(items.some((m) => m.motif === 'STOCK_DE_DEPART')).toBe(true);
    });
  });

  describe('« À compléter »', () => {
    it('le patron complète le prix et le seuil : la fiche sort de la liste toute seule', async () => {
      const created = data<Result>(
        await quickCreate({ nom: 'Huile 5 L', quantite: 8 }),
      );
      expect(created.aCompleter).toBe(true);
      const res = await request(server)
        .patch(`/api/v1/products/${created.productId}`)
        .set(auth(admin))
        .send({ prixAchat: 90_000, seuilAlerte: 4 });
      expect(res.status).toBe(200);
      const saved = await product(created.productId);
      expect(saved).toMatchObject({
        coutConnu: true,
        aCompleter: false,
        coutRevient: 90_000n,
      });
      const list = data<ToCompleteItem[]>(
        await get('/quick-add/to-complete?limit=100'),
      );
      expect(list.some((i) => i.id === created.productId)).toBe(false);
    });

    it('« vu » retire la fiche de la liste ; une fiche inconnue : 404', async () => {
      const created = data<Result>(
        await quickCreate({ nom: 'Cahier', quantite: 40 }),
      );
      await post(`/quick-add/to-complete/${created.productId}/seen`, {}).expect(
        201,
      );
      expect((await product(created.productId)).aCompleter).toBe(false);
      await post(
        '/quick-add/to-complete/00000000-0000-4000-8000-0000000fffff/seen',
        {},
      ).expect(404);
    });
  });

  describe('coût inconnu et bénéfice', () => {
    const sale = (productId: string, prixUnitaire?: number, quantite = 1) =>
      post('/sales', {
        lignes: [
          {
            productId,
            quantiteSaisie: quantite,
            ...(prixUnitaire !== undefined ? { prixUnitaire } : {}),
          },
        ],
        paiements: [
          { moyen: 'ESPECES', montant: (prixUnitaire ?? 18_000) * quantite },
        ],
      });
    const profit = async () =>
      data<{ beneficeEstime: number; beneficeSurPct: number }>(
        await get('/reports/dashboard').expect(200),
      );

    it('une vente au coût connu compte dans le bénéfice (100 %)', async () => {
      await sale(LAIT, 18_000, 2).expect(201);
      const { beneficeEstime, beneficeSurPct } = await profit();
      // (18 000 − 18 000) × 2 : le coût de revient est celui de la dernière réception.
      expect(beneficeEstime).toBe(0);
      expect(beneficeSurPct).toBe(100);
    });

    it('une vente au coût inconnu est exclue du bénéfice, qui dit sur quelle part il est calculé', async () => {
      const unknown = data<Result>(
        await quickCreate({ nom: 'Lait Nido', quantite: 6, seuilAlerte: 2 }),
      );
      await sale(unknown.productId, 36_000, 1).expect(201);
      const item = await prisma.saleItem.findFirstOrThrow({
        where: { productId: unknown.productId },
      });
      expect(item.coutConnu).toBe(false);
      const { beneficeEstime, beneficeSurPct } = await profit();
      // 36 000 vendus au total sur 72 000 ou plus de lignes : 36 000 n'est pas compté en bénéfice.
      expect(beneficeEstime).toBe(0);
      expect(beneficeSurPct).toBeLessThan(100);
      expect(beneficeSurPct).toBeGreaterThan(0);
      const sales = data<{ marge: number; margeSurPct: number }>(
        await get('/reports/sales').expect(200),
      );
      expect(sales.margeSurPct).toBe(beneficeSurPct);
    });

    it('les ventes d’avant gardent leur coût : les lignes existantes restent « connues »', async () => {
      const known = await prisma.saleItem.count({ where: { coutConnu: true } });
      expect(known).toBeGreaterThan(0);
    });
  });

  describe('réglage « seuil proposé par défaut » et « À commander »', () => {
    const names = async (): Promise<string[]> => {
      const res = await get('/stock/reorder').expect(200);
      return data<{ groupes: { lignes: { nom: string }[] }[] }>(
        res,
      ).groupes.flatMap((g) => g.lignes.map((l) => l.nom));
    };

    it('le patron lit et change le seuil par défaut ; le vendeur ne peut pas', async () => {
      await request(server)
        .patch('/api/v1/quick-add/settings')
        .set(auth(admin))
        .send({ seuilParDefaut: 4 })
        .expect(200);
      const res = await get('/quick-add/settings').expect(200);
      expect(data<{ seuilParDefaut: number }>(res).seuilParDefaut).toBe(4);
      await request(server)
        .patch('/api/v1/quick-add/settings')
        .set(auth(vendeur))
        .send({ seuilParDefaut: 9 })
        .expect(403);
      await request(server)
        .patch('/api/v1/quick-add/settings')
        .set(auth(admin))
        .send({ seuilParDefaut: -1 })
        .expect(400);
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { seuilParDefaut: 0 },
      });
    });

    it('un produit ajouté vite, sous son seuil, est à commander ; ajouter du stock le retire', async () => {
      const res = await quickCreate({
        nom: 'Bougies rapides',
        quantite: 2,
        seuilAlerte: 5,
        prixAchat: 300,
      }).expect(201);
      const { productId } = data<Result>(res);
      expect(await names()).toContain('Bougies rapides');

      await post('/quick-add/stock', { productId, quantite: 20 }).expect(201);
      expect(await names()).not.toContain('Bougies rapides');
    });

    it('un produit sans seuil mais en stock n’est pas à commander', async () => {
      await quickCreate({ nom: 'Sans seuil', quantite: 8 }).expect(201);
      expect(await names()).not.toContain('Sans seuil');
    });
  });

  describe('hors ligne (/sync/push)', () => {
    interface PushResult {
      opId: string;
      statut: string;
      erreur?: string | null;
    }
    const push = async (
      operations: object[],
      token: string,
    ): Promise<PushResult[]> =>
      data<{ resultats: PushResult[] }>(
        await request(server)
          .post('/api/v1/sync/push')
          .set(auth(token))
          .send({ operations })
          .expect(200),
      ).resultats;
    const op = (
      type: string,
      entityId: string,
      payload: object,
      opId: string,
    ) => ({
      opId,
      type,
      entityId,
      occurredAt: new Date(Date.now() - 60_000).toISOString(),
      payload,
    });

    it('créer un produit puis le vendre sans réseau : dans l’ordre, sans doublon, stock juste', async () => {
      const productId = '00000000-0000-4000-8000-00000000cc01';
      const saleId = '00000000-0000-4000-8000-00000000cc02';
      const create = op(
        'product.quick-create',
        productId,
        {
          nom: 'Piles Duracell',
          unitId,
          quantite: 6,
          codeBarres: '5000394000011',
        },
        '00000000-0000-4000-8000-00000000cc03',
      );
      const sell = op(
        'sale.create',
        saleId,
        {
          lignes: [{ productId, quantiteSaisie: 1, prixUnitaire: 12_000 }],
          paiements: [{ moyen: 'ESPECES', montant: 12_000 }],
        },
        '00000000-0000-4000-8000-00000000cc04',
      );
      const first = await push([create, sell], vendeur);
      expect(first.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(productId)).toBe(5);
      // L'envoi est répété (réponse perdue) : rien n'est compté deux fois.
      const again = await push([create, sell], vendeur);
      expect(again.every((r) => r.statut === 'APPLIQUEE')).toBe(true);
      expect(await stockOf(productId)).toBe(5);
      expect(await prisma.product.count({ where: { id: productId } })).toBe(1);
      expect(await prisma.sale.count({ where: { id: saleId } })).toBe(1);
      expect(await entries(productId)).toHaveLength(1);
      const created = await product(productId);
      expect(created).toMatchObject({ coutConnu: false, aCompleter: true });
    });

    it('ajouter du stock sans réseau : une seule fois, même si l’envoi est répété', async () => {
      const before = await stockOf(LAIT);
      const add = op(
        'stock.quick-add',
        LAIT,
        { productId: LAIT, quantite: 2, packagingId: CARTON },
        '00000000-0000-4000-8000-00000000cc05',
      );
      expect((await push([add], vendeur))[0]?.statut).toBe('APPLIQUEE');
      await push([add], vendeur);
      expect(await stockOf(LAIT)).toBe(before + 24);
    });

    it('le serveur refuse un prix d’achat envoyé par un vendeur, même hors ligne', async () => {
      const productId = '00000000-0000-4000-8000-00000000cc06';
      const [result] = await push(
        [
          op(
            'product.quick-create',
            productId,
            { nom: 'Triche', unitId, quantite: 3, prixAchat: 500 },
            '00000000-0000-4000-8000-00000000cc07',
          ),
        ],
        vendeur,
      );
      expect(result?.statut).toBe('REJETEE');
      expect(await prisma.product.count({ where: { id: productId } })).toBe(0);
      const [price] = await push(
        [
          op(
            'stock.quick-add',
            LAIT,
            { productId: LAIT, quantite: 1, prixUnitaire: 10 },
            '00000000-0000-4000-8000-00000000cc08',
          ),
        ],
        vendeur,
      );
      expect(price?.statut).toBe('REJETEE');
    });

    it('le patron envoie un ajout avec prix : l’achat arrivé et payé est créé', async () => {
      const before = await stockOf(LAIT);
      const [result] = await push(
        [
          op(
            'stock.quick-add',
            LAIT,
            {
              productId: LAIT,
              quantite: 1,
              packagingId: CARTON,
              prixUnitaire: 240_000,
            },
            '00000000-0000-4000-8000-00000000cc09',
          ),
        ],
        admin,
      );
      expect(result?.statut).toBe('APPLIQUEE');
      expect(await stockOf(LAIT)).toBe(before + 12);
      expect(
        await prisma.purchase.count({ where: { origine: 'AJOUT_RAPIDE' } }),
      ).toBeGreaterThan(1);
    });
  });
});
