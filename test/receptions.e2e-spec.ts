/**
 * S-08 : les réceptions d'achats de bout en bout, sur une vraie base PostgreSQL. Elles
 * touchent au stock et à l'argent : stock, coût de revient et valeur doivent être exacts.
 * Jamais sur Neon ni sur la base de développement : la base est vidée au démarrage.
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
}

interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}

interface Purchase {
  id: string;
  statutReception: string;
  lignes: {
    id: string;
    productId: string;
    quantite: number;
    quantiteRecue: number;
  }[];
  receptions: {
    id: string;
    date: string;
    frais: number;
    lignes: {
      productId: string;
      nom: string;
      quantite: number;
      datePeremption: string | null;
      coutRevientUnitaire: number;
    }[];
  }[];
}

describe('Réceptions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const kgId = '00000000-0000-4000-8000-0000000000a2';
  const [SAVON, RIZ, EAU, SUCRE, LAIT, VOISIN] = [1, 2, 3, 4, 5, 6].map(
    (n) => `00000000-0000-4000-8000-00000000d0${String(n).padStart(2, '0')}`,
  ) as [string, string, string, string, string, string];
  const CARTON = '00000000-0000-4000-8000-00000000e001';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const createPurchase = async (lignes: object[]): Promise<Purchase> =>
    (
      (
        await request(server)
          .post('/api/v1/purchases')
          .set(auth(admin))
          .send({ lignes })
          .expect(201)
      ).body as Envelope<Purchase>
    ).data;
  const receive = (purchaseId: string, body: object, token = admin) =>
    request(server)
      .post(`/api/v1/purchases/${purchaseId}/receptions`)
      .set(auth(token))
      .send(body);
  const detail = async (purchaseId: string): Promise<Purchase> =>
    (
      (
        await request(server)
          .get(`/api/v1/purchases/${purchaseId}`)
          .set(auth(admin))
          .expect(200)
      ).body as Envelope<Purchase>
    ).data;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;
  /** L'ordre des lignes rendues n'est pas celui de la saisie : on les retrouve par produit. */
  const lineOf = (purchase: Purchase, productId: string): string =>
    purchase.lignes.find((l) => l.productId === productId)?.id ?? '';

  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );
  const costOf = async (productId: string): Promise<bigint> =>
    (await prisma.product.findUniqueOrThrow({ where: { id: productId } }))
      .coutRevient;
  const movements = (productId: string) =>
    prisma.stockMovement.findMany({
      where: { productId },
      orderBy: { occurredAt: 'asc' },
    });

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
    const autreUnit = '00000000-0000-4000-8000-0000000000b1';
    await prisma.unit.createMany({
      data: [
        { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
        { id: autreUnit, boutiqueId: autre.id, code: 'PIECE', nom: 'pièce' },
      ],
    });
    for (const [pid, nom, unit] of [
      [SAVON, 'Savon Lux', unitId],
      [RIZ, 'Riz en vrac', kgId],
      [EAU, 'Eau 1,5 l', unitId],
      [SUCRE, 'Sucre', unitId],
      [LAIT, 'Lait', unitId],
    ] as const) {
      await prisma.product.create({
        data: { id: pid, boutiqueId, unitId: unit, nom, prixVente: 20_000n },
      });
    }
    await prisma.product.create({
      data: {
        id: VOISIN,
        boutiqueId: autre.id,
        unitId: autreUnit,
        nom: 'Voisin',
        prixVente: 1n,
      },
    });
    await prisma.productPackaging.create({
      data: {
        id: CARTON,
        boutiqueId,
        productId: SAVON,
        nom: 'Carton',
        quantiteBase: 24,
      },
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session, puis purchases.manage : le vendeur n’y a pas droit', async () => {
    await request(server)
      .post('/api/v1/purchases/00000000-0000-4000-8000-0000000fffff/receptions')
      .send({})
      .expect(401);
    await receive(
      '00000000-0000-4000-8000-0000000fffff',
      { lignes: [] },
      vendeur,
    ).expect(403);
  });

  describe('10 cartons commandés, 6 puis 4 reçus, avec des frais (la règle de la feuille de route)', () => {
    let purchase: Purchase;
    let itemId = '';

    beforeAll(async () => {
      purchase = await createPurchase([
        {
          productId: SAVON,
          packagingId: CARTON,
          nbConditionnements: 10,
          coutConditionnement: 252_000,
        },
      ]);
      itemId = purchase.lignes[0]?.id ?? '';
    });

    it('la commande seule ne met rien en stock', async () => {
      expect(await stockOf(SAVON)).toBe(0);
      expect(await costOf(SAVON)).toBe(0n);
    });

    it('6 cartons (144 pièces) avec 14 400 de frais : stock 144, coût de revient 10 600, achat « en partie reçu »', async () => {
      const res = await receive(purchase.id, {
        date: '2026-12-02',
        frais: 14_400,
        lignes: [
          {
            purchaseItemId: itemId,
            quantite: 144,
            datePeremption: '2027-03-31',
          },
        ],
      }).expect(200);
      const body = (res.body as Envelope<Purchase>).data;

      // (144 × 10 500 + 14 400) ÷ 144 = 10 600 exactement.
      expect(await stockOf(SAVON)).toBe(144);
      expect(await costOf(SAVON)).toBe(10_600n);
      expect(body.statutReception).toBe('PARTIEL');
      expect(body.lignes[0]).toMatchObject({
        quantite: 240,
        quantiteRecue: 144,
      });
      expect(body.receptions).toHaveLength(1);
      expect(body.receptions[0]).toMatchObject({
        date: '2026-12-02',
        frais: 14_400,
        lignes: [
          {
            productId: SAVON,
            nom: 'Savon Lux',
            quantite: 144,
            datePeremption: '2027-03-31',
            coutRevientUnitaire: 10_600,
          },
        ],
      });
    });

    it('le mouvement RECEPTION garde son coût et renvoie à l’achat', async () => {
      const [movement] = await movements(SAVON);

      expect(movement).toMatchObject({
        type: 'RECEPTION',
        coutUnitaire: 10_600n,
        refType: 'purchase',
        refId: purchase.id,
      });
      expect(Number(movement?.quantite.toString())).toBe(144);
      expect(Number(movement?.stockAvant.toString())).toBe(0);
      expect(Number(movement?.stockApres.toString())).toBe(144);
    });

    it('la péremption est gardée sur le produit pour l’alerte « bientôt périmé »', async () => {
      const product = await prisma.product.findUniqueOrThrow({
        where: { id: SAVON },
      });

      expect(product.datePeremption?.toISOString().slice(0, 10)).toBe(
        '2027-03-31',
      );
    });

    it('la valeur du stock au coût de revient : 144 × 10 600 = 1 526 400', async () => {
      const res = await request(server)
        .get('/api/v1/stock/summary')
        .set(auth(admin))
        .expect(200);

      expect(
        (res.body as Envelope<{ valeurTotale: number }>).data.valeurTotale,
      ).toBe(1_526_400);
    });

    it('les 4 cartons restants (96 pièces) sans frais : stock 240, coût 10 500, achat « reçu »', async () => {
      const res = await receive(purchase.id, {
        lignes: [{ purchaseItemId: itemId, quantite: 96 }],
      }).expect(200);
      const body = (res.body as Envelope<Purchase>).data;

      expect(await stockOf(SAVON)).toBe(240);
      expect(await costOf(SAVON)).toBe(10_500n);
      expect(body.statutReception).toBe('RECU');
      expect(body.lignes[0]).toMatchObject({
        quantite: 240,
        quantiteRecue: 240,
      });
      expect(body.receptions).toHaveLength(2);
    });

    it('chaque mouvement garde son propre coût ; le stock égale la somme des mouvements', async () => {
      const all = await movements(SAVON);

      expect(all.map((m) => m.coutUnitaire)).toEqual([10_600n, 10_500n]);
      expect(all.map((m) => Number(m.quantite.toString()))).toEqual([144, 96]);
      expect(Number(all[1]?.stockAvant.toString())).toBe(144);
      expect(Number(all[1]?.stockApres.toString())).toBe(240);
    });

    it('la valeur du stock suit le dernier coût de revient : 240 × 10 500 = 2 520 000', async () => {
      const res = await request(server)
        .get('/api/v1/stock/summary')
        .set(auth(admin))
        .expect(200);

      expect(
        (res.body as Envelope<{ valeurTotale: number }>).data.valeurTotale,
      ).toBe(2_520_000);
    });

    it('tout est reçu : une nouvelle réception est refusée avec « il ne reste rien »', async () => {
      const res = await receive(purchase.id, {
        lignes: [{ purchaseItemId: itemId, quantite: 1 }],
      }).expect(422);

      expect(code(res)).toBe('RECEPTION_EXCEEDS_ORDERED');
      expect((res.body as ErrorBody).error.details).toMatchObject({
        restant: 0,
      });
      expect(await stockOf(SAVON)).toBe(240);
    });
  });

  describe('les refus n’écrivent rien', () => {
    it('plus que ce qui reste : RECEPTION_EXCEEDS_ORDERED avec le restant, stock intact', async () => {
      const purchase = await createPurchase([
        { productId: EAU, nbConditionnements: 100, coutConditionnement: 400 },
      ]);
      const itemId = purchase.lignes[0]?.id ?? '';
      await receive(purchase.id, {
        lignes: [{ purchaseItemId: itemId, quantite: 30 }],
      }).expect(200);

      const res = await receive(purchase.id, {
        lignes: [{ purchaseItemId: itemId, quantite: 71 }],
      }).expect(422);

      expect(code(res)).toBe('RECEPTION_EXCEEDS_ORDERED');
      expect((res.body as ErrorBody).error.details).toMatchObject({
        restant: 70,
      });
      expect(await stockOf(EAU)).toBe(30);
      expect((await detail(purchase.id)).receptions).toHaveLength(1);
    });

    it('un seul refus annule toute la réception : la ligne correcte n’entre pas non plus', async () => {
      const purchase = await createPurchase([
        { productId: SUCRE, nbConditionnements: 10, coutConditionnement: 800 },
        { productId: LAIT, nbConditionnements: 5, coutConditionnement: 2_000 },
      ]);
      const res = await receive(purchase.id, {
        lignes: [
          { purchaseItemId: lineOf(purchase, SUCRE), quantite: 10 },
          { purchaseItemId: lineOf(purchase, LAIT), quantite: 6 },
        ],
      }).expect(422);

      expect(code(res)).toBe('RECEPTION_EXCEEDS_ORDERED');
      expect(await stockOf(SUCRE)).toBe(0);
      expect(await stockOf(LAIT)).toBe(0);
      expect((await detail(purchase.id)).statutReception).toBe('EN_ATTENTE');
    });

    it('une unité entière refuse une décimale ; le poids l’accepte', async () => {
      const purchase = await createPurchase([
        { productId: SUCRE, nbConditionnements: 10, coutConditionnement: 800 },
        { productId: RIZ, nbConditionnements: 100, coutConditionnement: 7_600 },
      ]);
      const refused = await receive(purchase.id, {
        lignes: [{ purchaseItemId: lineOf(purchase, SUCRE), quantite: 1.5 }],
      }).expect(422);
      expect((refused.body as ErrorBody).error).toMatchObject({
        code: 'DECIMAL_NOT_ALLOWED',
        details: { unit: 'pièce' },
      });

      await receive(purchase.id, {
        lignes: [{ purchaseItemId: lineOf(purchase, RIZ), quantite: 42.5 }],
      }).expect(200);
      expect(await stockOf(RIZ)).toBe(42.5);
    });

    it('une ligne d’un autre achat, une ligne répétée, un achat inconnu ou d’une autre boutique', async () => {
      const a = await createPurchase([
        { productId: LAIT, nbConditionnements: 5, coutConditionnement: 2_000 },
      ]);
      const b = await createPurchase([
        { productId: LAIT, nbConditionnements: 5, coutConditionnement: 2_000 },
      ]);
      const itemA = a.lignes[0]?.id ?? '';
      const itemB = b.lignes[0]?.id ?? '';

      await receive(a.id, {
        lignes: [{ purchaseItemId: itemB, quantite: 1 }],
      }).expect(400);
      await receive(a.id, {
        lignes: [
          { purchaseItemId: itemA, quantite: 1 },
          { purchaseItemId: itemA, quantite: 1 },
        ],
      }).expect(400);
      await receive('00000000-0000-4000-8000-0000000fffff', {
        lignes: [{ purchaseItemId: itemA, quantite: 1 }],
      }).expect(404);

      const autrePurchase = '00000000-0000-4000-8000-0000000a0099';
      const autreBoutique = await prisma.boutique.findFirstOrThrow({
        where: { nom: 'Autre' },
      });
      await prisma.purchase.create({
        data: {
          id: autrePurchase,
          boutiqueId: autreBoutique.id,
          numero: 'ACH-0001',
          date: new Date(),
          totalMarchandise: 1n,
          userId: (
            await prisma.user.findFirstOrThrow({ where: { boutiqueId } })
          ).id,
          occurredAt: new Date(),
        },
      });
      await receive(autrePurchase, {
        lignes: [{ purchaseItemId: itemA, quantite: 1 }],
      }).expect(404);
    });

    it('refuse une demande mal formée : 400', async () => {
      const purchase = await createPurchase([
        { productId: LAIT, nbConditionnements: 5, coutConditionnement: 2_000 },
      ]);
      const itemId = purchase.lignes[0]?.id ?? '';
      const valid = { purchaseItemId: itemId, quantite: 1 };

      for (const bad of [
        {},
        { lignes: [] },
        { lignes: [{ ...valid, quantite: 0 }] },
        { lignes: [{ ...valid, quantite: -1 }] },
        { lignes: [{ ...valid, quantite: 1.2345 }] },
        { lignes: [{ ...valid, purchaseItemId: 'pas-un-uuid' }] },
        { lignes: [{ ...valid, datePeremption: 'bientôt' }] },
        { lignes: [valid], frais: -5 },
        { lignes: [valid], frais: 10.5 },
        { lignes: [valid], date: 'hier' },
        { lignes: [valid], total: 5 },
      ]) {
        await receive(purchase.id, bad).expect(400);
      }
      expect(await stockOf(LAIT)).toBe(0);
    });
  });

  describe('les frais sont répartis sur les lignes au prorata de leur valeur (RG-22)', () => {
    it('100 × 3 000 et 50 × 2 000 avec 40 000 de frais : 30 000 + 10 000, coûts 3 300 et 2 200', async () => {
      const purchase = await createPurchase([
        {
          productId: SUCRE,
          nbConditionnements: 100,
          coutConditionnement: 3_000,
        },
        { productId: LAIT, nbConditionnements: 50, coutConditionnement: 2_000 },
      ]);
      const res = await receive(purchase.id, {
        frais: 40_000,
        lignes: [
          { purchaseItemId: lineOf(purchase, SUCRE), quantite: 100 },
          { purchaseItemId: lineOf(purchase, LAIT), quantite: 50 },
        ],
      }).expect(200);
      const body = (res.body as Envelope<Purchase>).data;

      const costs = Object.fromEntries(
        (body.receptions[0]?.lignes ?? []).map((l) => [
          l.productId,
          l.coutRevientUnitaire,
        ]),
      );
      expect(costs).toEqual({ [SUCRE]: 3_300, [LAIT]: 2_200 });
      expect(await costOf(SUCRE)).toBe(3_300n);
      expect(await costOf(LAIT)).toBe(2_200n);
      expect(body.statutReception).toBe('RECU');
    });
  });

  describe('deux réceptions simultanées', () => {
    it('150 + 150 sur 240 commandés : une seule passe, le stock ne dépasse jamais la commande', async () => {
      const purchase = await createPurchase([
        { productId: SUCRE, nbConditionnements: 240, coutConditionnement: 500 },
      ]);
      const itemId = purchase.lignes[0]?.id ?? '';
      const before = await stockOf(SUCRE);

      const results = await Promise.all([
        receive(purchase.id, {
          lignes: [{ purchaseItemId: itemId, quantite: 150 }],
        }),
        receive(purchase.id, {
          lignes: [{ purchaseItemId: itemId, quantite: 150 }],
        }),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
      expect(await stockOf(SUCRE)).toBe(before + 150);
      expect((await detail(purchase.id)).lignes[0]?.quantiteRecue).toBe(150);
    });
  });

  describe('lien avec le reste de l’application', () => {
    it('une réception se retrouve dans les mouvements de stock, et peut s’annuler : l’achat redevient à recevoir (S-02)', async () => {
      const purchase = await createPurchase([
        { productId: LAIT, nbConditionnements: 12, coutConditionnement: 2_000 },
      ]);
      const itemId = purchase.lignes[0]?.id ?? '';
      const before = await stockOf(LAIT);
      await receive(purchase.id, {
        lignes: [{ purchaseItemId: itemId, quantite: 12 }],
      }).expect(200);
      const [movement] = (await movements(LAIT)).slice(-1);

      await request(server)
        .post(`/api/v1/stock/movements/${movement?.id}/reverse`)
        .set(auth(admin))
        .send({ motif: 'Livraison refusée' })
        .expect(200);

      expect(await stockOf(LAIT)).toBe(before);
      // L'achat redevient « à recevoir » : il ne dit pas « reçu » alors que le stock ne l'a plus.
      const after = await detail(purchase.id);
      expect(after.lignes[0]?.quantiteRecue).toBe(0);
      expect(after.statutReception).toBe('EN_ATTENTE');
      await receive(purchase.id, {
        lignes: [{ purchaseItemId: itemId, quantite: 12 }],
      }).expect(200);
      expect(await stockOf(LAIT)).toBe(before + 12);
    });
  });
});
