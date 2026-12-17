/**
 * S-05 : les inventaires de bout en bout, sur une vraie base PostgreSQL. Jamais sur
 * Neon ni sur la base de développement : la base est vidée au démarrage.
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
import { StockLedger } from '../src/modules/stock/stock-ledger';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total: number };
}

interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}

interface Line {
  productId: string;
  nom: string;
  quantiteTheorique: number;
  quantiteComptee: number;
  ecart: number;
  valeurEcart: number;
}

interface Inventory {
  id: string;
  numero: string;
  statut: string;
  note: string | null;
  creePar: string;
  validePar: string | null;
  produits: number;
  ecarts: number | null;
  valeurEcart: number | null;
  valideLe: string | null;
  lignes: Line[];
  nbEcarts: number;
  totalEcart: number;
}

describe('Inventaires (e2e)', () => {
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
  const [SAVON, RIZ, EAU, SUCRE, VOISIN] = [1, 2, 3, 4, 5].map(
    (n) => `00000000-0000-4000-8000-00000000a0${String(n).padStart(2, '0')}`,
  ) as [string, string, string, string, string];
  let autreInventaire = '';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1/inventories${path}`).set(auth(token));
  const post = (path: string, body: object = {}, token = admin) =>
    request(server)
      .post(`/api/v1/inventories${path}`)
      .set(auth(token))
      .send(body);
  const count = (
    id: string,
    productId: string,
    quantiteComptee: number,
    token = admin,
  ) =>
    request(server)
      .put(`/api/v1/inventories/${id}/items/${productId}`)
      .set(auth(token))
      .send({ quantiteComptee });
  const remove = (id: string, productId: string) =>
    request(server)
      .delete(`/api/v1/inventories/${id}/items/${productId}`)
      .set(auth(admin));
  const detail = async (id: string): Promise<Inventory> =>
    ((await get(`/${id}`).expect(200)).body as Envelope<Inventory>).data;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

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

  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );

  const inventoryMovements = (inventoryId: string) =>
    prisma.stockMovement.findMany({
      where: { refType: 'inventory', refId: inventoryId },
      orderBy: { productId: 'asc' },
    });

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
    const autreUnit = '00000000-0000-4000-8000-0000000000b1';
    await prisma.unit.createMany({
      data: [
        { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
        { id: autreUnit, boutiqueId: autre.id, code: 'PIECE', nom: 'pièce' },
      ],
    });
    for (const [pid, nom, unit, cout] of [
      [SAVON, 'Savon Lux', unitId, 1000n],
      [RIZ, 'Riz en vrac', kgId, 500n],
      [EAU, 'Eau 1,5 l', unitId, 400n],
      [SUCRE, 'Sucre', unitId, 800n],
    ] as const) {
      await prisma.product.create({
        data: {
          id: pid,
          boutiqueId,
          unitId: unit,
          nom,
          prixVente: 2000n,
          coutRevient: cout,
        },
      });
    }
    await prisma.product.create({
      data: {
        id: VOISIN,
        boutiqueId: autre.id,
        unitId: autreUnit,
        nom: 'Produit voisin',
        prixVente: 1000n,
        coutRevient: 100n,
      },
    });
    autreInventaire = '00000000-0000-4000-8000-00000000b001';
    await prisma.inventory.create({
      data: {
        id: autreInventaire,
        boutiqueId: autre.id,
        numero: 'INV-001',
        creeParId: adminUserId,
      },
    });
    await move(SAVON, 34);
    await move(RIZ, 20);
    await move(EAU, 10);
    await move(SUCRE, 5);
    await move(VOISIN, 50, autre.id);

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session, puis inventories.manage : le vendeur n’y a pas droit', async () => {
    await request(server).get('/api/v1/inventories').expect(401);
    await get('', vendeur).expect(403);
    await post('', {}, vendeur).expect(403);
    await get(`/${autreInventaire}`, vendeur).expect(403);
  });

  describe('une session à la fois', () => {
    let first = '';

    it('crée la session : INV-001, en cours, au nom de l’admin', async () => {
      const res = await post('', { note: '  Inventaire de décembre ' }).expect(
        201,
      );
      const body = (res.body as Envelope<Inventory>).data;

      expect(body).toMatchObject({
        numero: 'INV-001',
        statut: 'EN_COURS',
        note: 'Inventaire de décembre',
        creePar: 'Admin',
        produits: 0,
        ecarts: null,
        lignes: [],
      });
      first = body.id;
    });

    it('une deuxième session est refusée : INVENTORY_ALREADY_OPEN avec la session en cours', async () => {
      const res = await post('').expect(409);

      expect(code(res)).toBe('INVENTORY_ALREADY_OPEN');
      expect((res.body as ErrorBody).error.details).toEqual({
        inventoryId: first,
      });
    });

    it('abandonner libère la place : INV-002 peut être créée', async () => {
      await post(`/${first}/abandon`).expect(200);

      const res = await post('').expect(201);

      expect((res.body as Envelope<Inventory>).data.numero).toBe('INV-002');
      await post(
        `/${(res.body as Envelope<Inventory>).data.id}/abandon`,
      ).expect(200);
    });

    it('cinq créations simultanées : une seule passe', async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () => post('')),
      );

      expect(results.map((r) => r.status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
      const created = results.find((r) => r.status === 201);
      await post(
        `/${(created?.body as Envelope<Inventory>).data.id}/abandon`,
      ).expect(200);
    });
  });

  describe('comptage', () => {
    let id = '';

    beforeAll(async () => {
      id = ((await post('').expect(201)).body as Envelope<Inventory>).data.id;
    });

    it('ajoute un produit : l’écart se calcule avec le stock du moment, en GNF', async () => {
      const res = await count(id, SAVON, 30).expect(200);

      expect((res.body as Envelope<Line>).data).toMatchObject({
        productId: SAVON,
        nom: 'Savon Lux',
        quantiteTheorique: 34,
        quantiteComptee: 30,
        ecart: -4,
        valeurEcart: -4000,
      });
    });

    it('recompter remplace le comptage, sans doublon', async () => {
      await count(id, SAVON, 31).expect(200);

      const body = await detail(id);

      expect(body.lignes).toHaveLength(1);
      expect(body.lignes[0]).toMatchObject({ quantiteComptee: 31, ecart: -3 });
    });

    it('le stock bouge après le comptage : l’écart ne change pas (théorique = stock à l’heure du comptage)', async () => {
      await move(SAVON, -2);

      const line = (await detail(id)).lignes[0];

      expect(line).toMatchObject({
        quantiteTheorique: 34,
        ecart: -3,
        valeurEcart: -3000,
      });
      await move(SAVON, 2);
    });

    it('une unité entière refuse une décimale, une unité décimale l’accepte', async () => {
      const refused = await count(id, SAVON, 2.5).expect(422);
      expect((refused.body as ErrorBody).error).toMatchObject({
        code: 'DECIMAL_NOT_ALLOWED',
        details: { unit: 'pièce' },
      });

      const res = await count(id, RIZ, 18.5).expect(200);
      expect((res.body as Envelope<Line>).data).toMatchObject({
        ecart: -1.5,
        valeurEcart: -750,
      });
    });

    it('compter zéro est permis ; un comptage négatif est refusé', async () => {
      await count(id, EAU, 0).expect(200);
      await count(id, EAU, -1).expect(400);
      await count(id, EAU, 1.2345).expect(400);
    });

    it('un produit inconnu ou d’une autre boutique : 404', async () => {
      await count(id, VOISIN, 5).expect(404);
      await count(id, '00000000-0000-4000-8000-0000000009ff', 5).expect(404);
      await count('00000000-0000-4000-8000-0000000009ff', SAVON, 5).expect(404);
      await count(autreInventaire, SAVON, 5).expect(404);
    });

    it('retire une ligne ; la retirer encore : 404', async () => {
      await remove(id, EAU).expect(204);
      await remove(id, EAU).expect(404);

      expect((await detail(id)).lignes.map((l) => l.productId).sort()).toEqual(
        [RIZ, SAVON].sort(),
      );
    });

    it('le détail donne le nombre d’écarts et leur valeur totale', async () => {
      const body = await detail(id);

      expect(body.produits).toBe(2);
      expect(body.nbEcarts).toBe(2);
      expect(body.totalEcart).toBe(-3000 - 750);
      expect(body.ecarts).toBeNull();
    });

    it('un inventaire d’une autre boutique est introuvable', async () => {
      await get(`/${autreInventaire}`).expect(404);
      await get('/pas-un-uuid').expect(400);
    });

    afterAll(async () => {
      await post(`/${id}/abandon`);
    });
  });

  describe('validation', () => {
    let id = '';
    let savonBefore = 0;

    beforeAll(async () => {
      id = (
        (await post('', { note: 'À valider' }).expect(201))
          .body as Envelope<Inventory>
      ).data.id;
    });

    it('une session sans produit ne se valide pas', async () => {
      await post(`/${id}/validate`).expect(422);
      expect((await detail(id)).statut).toBe('EN_COURS');
    });

    it('fige le théorique, crée un mouvement INVENTAIRE par écart, ajuste le stock', async () => {
      savonBefore = await stockOf(SAVON);
      await count(id, SAVON, savonBefore - 4).expect(200); // manque 4
      await count(id, RIZ, 23.5).expect(200); // excédent 3,5 (stock 20)
      await count(id, SUCRE, 5).expect(200); // égal : aucun mouvement
      await move(EAU, -3);

      const res = await post(`/${id}/validate`).expect(200);
      const body = (res.body as Envelope<Inventory>).data;

      expect(body).toMatchObject({
        statut: 'VALIDE',
        validePar: 'Admin',
        produits: 3,
        ecarts: 2,
        nbEcarts: 2,
      });
      expect(body.valideLe).not.toBeNull();
      expect(body.valeurEcart).toBe(-4000 + 1750);
      expect(await stockOf(SAVON)).toBe(savonBefore - 4);
      expect(await stockOf(RIZ)).toBe(23.5);
      expect(await stockOf(SUCRE)).toBe(5);
    });

    it('les mouvements créés sont liés à l’inventaire, de type INVENTAIRE, au nom de l’admin', async () => {
      const movements = await inventoryMovements(id);

      expect(movements).toHaveLength(2);
      expect(movements.map((m) => m.type)).toEqual([
        'INVENTAIRE',
        'INVENTAIRE',
      ]);
      const savon = movements.find((m) => m.productId === SAVON);
      expect(savon).toMatchObject({
        motif: 'COMPTAGE',
        userId: adminUserId,
        coutUnitaire: 1000n,
      });
      expect(Number(savon?.quantite.toString())).toBe(-4);
      expect(Number(savon?.stockAvant.toString())).toBe(savonBefore);
      expect(Number(savon?.stockApres.toString())).toBe(savonBefore - 4);
    });

    it('les lignes restent figées, même quand le stock bouge après', async () => {
      const before = await detail(id);
      await move(SAVON, 100);
      await move(RIZ, -5);

      const after = await detail(id);

      expect(after.lignes).toEqual(before.lignes);
      const savon = after.lignes.find((l) => l.productId === SAVON);
      expect(savon).toMatchObject({
        quantiteTheorique: savonBefore,
        quantiteComptee: savonBefore - 4,
        ecart: -4,
        valeurEcart: -4000,
      });
      expect(after.totalEcart).toBe(-4000 + 1750);
    });

    it('une session validée ne se modifie plus : INVENTORY_CLOSED', async () => {
      for (const res of [
        await count(id, EAU, 5),
        await remove(id, SAVON),
        await post(`/${id}/validate`),
        await post(`/${id}/abandon`),
      ]) {
        expect(res.status).toBe(409);
        expect(code(res)).toBe('INVENTORY_CLOSED');
      }
      expect((await detail(id)).lignes).toHaveLength(3);
    });

    it('un mouvement d’inventaire ne s’annule pas comme une sortie : MOVEMENT_NOT_REVERSIBLE', async () => {
      const [movement] = await inventoryMovements(id);

      const res = await request(server)
        .post(`/api/v1/stock/movements/${movement?.id}/reverse`)
        .set(auth(admin))
        .send({ motif: 'Erreur' })
        .expect(422);

      expect(code(res)).toBe('MOVEMENT_NOT_REVERSIBLE');
    });

    it('apparaît dans l’historique avec ses écarts et leur valeur', async () => {
      const res = await get('?statut=VALIDE').expect(200);
      const items = (res.body as Envelope<Inventory[]>).data;

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        id,
        numero: expect.stringMatching(/^INV-\d{3}$/) as string,
        statut: 'VALIDE',
        produits: 3,
        ecarts: 2,
        valeurEcart: -2250,
      });
    });
  });

  describe('validation et stock qui bouge', () => {
    it('compté juste, puis 4 vendus avant de valider : le stock garde la vente, aucun écart', async () => {
      const id = ((await post('').expect(201)).body as Envelope<Inventory>).data
        .id;
      const start = await stockOf(EAU);
      await count(id, EAU, start).expect(200); // compté = stock : aucun écart pour l'instant
      await move(EAU, -4); // 4 vendus pendant l'inventaire

      await post(`/${id}/validate`).expect(200);

      const line = (await detail(id)).lignes[0];
      expect(line).toMatchObject({
        quantiteTheorique: start,
        quantiteComptee: start,
        ecart: 0,
      });
      expect(await stockOf(EAU)).toBe(start - 4);
      expect(await inventoryMovements(id)).toHaveLength(0);
    });

    it('il manquait 2 au comptage, puis 3 vendus : la validation n’enlève que les 2', async () => {
      const id = ((await post('').expect(201)).body as Envelope<Inventory>).data
        .id;
      const start = await stockOf(RIZ);
      await count(id, RIZ, start - 2).expect(200);
      await move(RIZ, -3);

      await post(`/${id}/validate`).expect(200);

      expect(await stockOf(RIZ)).toBe(start - 5);
      expect((await detail(id)).lignes[0]).toMatchObject({
        quantiteTheorique: start,
        quantiteComptee: start - 2,
        ecart: -2,
        valeurEcart: -1000,
      });
    });
  });

  describe('une vente faite avant le comptage, reçue après la validation', () => {
    const sell = (quantite: number, occurredAt: Date) =>
      prisma.$transaction((tx) =>
        ledger.record(tx, {
          boutiqueId,
          productId: SUCRE,
          type: 'VENTE',
          quantite: -quantite,
          userId: adminUserId,
          occurredAt,
        }),
      );

    it('était déjà dans le comptage : le stock ne baisse pas deux fois, et ce n’est pas une perte', async () => {
      await move(SUCRE, 40 - (await stockOf(SUCRE)));
      const beforeCount = new Date();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const id = ((await post('').expect(201)).body as Envelope<Inventory>).data
        .id;
      // 5 vendus sur un autre téléphone, sans Internet : il en reste 35 en rayon.
      await count(id, SUCRE, 35).expect(200);
      await post(`/${id}/validate`).expect(200);
      expect(await stockOf(SUCRE)).toBe(35);

      await sell(5, beforeCount);

      expect(await stockOf(SUCRE)).toBe(35);
      expect((await detail(id)).lignes[0]).toMatchObject({
        quantiteTheorique: 35,
        quantiteComptee: 35,
        ecart: 0,
        valeurEcart: 0,
      });

      await sell(2, new Date());

      expect(await stockOf(SUCRE)).toBe(33);
    });
  });

  describe('abandon', () => {
    it('ne touche pas au stock et ne crée aucun mouvement', async () => {
      const id = ((await post('').expect(201)).body as Envelope<Inventory>).data
        .id;
      const before = await stockOf(SUCRE);
      await count(id, SUCRE, 1).expect(200);

      const res = await post(`/${id}/abandon`).expect(200);

      expect((res.body as Envelope<Inventory>).data.statut).toBe('ABANDONNE');
      expect(await stockOf(SUCRE)).toBe(before);
      expect(await inventoryMovements(id)).toHaveLength(0);
      await count(id, SUCRE, 2).expect(409);
    });
  });

  describe('deux validations simultanées', () => {
    it('une seule passe : les mouvements ne sont créés qu’une fois', async () => {
      const id = ((await post('').expect(201)).body as Envelope<Inventory>).data
        .id;
      const before = await stockOf(SAVON);
      await count(id, SAVON, before - 7).expect(200);

      const results = await Promise.all(
        Array.from({ length: 3 }, () => post(`/${id}/validate`)),
      );

      expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      expect(await stockOf(SAVON)).toBe(before - 7);
      expect(await inventoryMovements(id)).toHaveLength(1);
    });
  });

  describe('historique', () => {
    it('liste du plus récent au plus ancien, avec recherche, filtre et pagination', async () => {
      const all = (await get('?limit=100').expect(200)).body as Envelope<
        Inventory[]
      >;

      const numbers = all.data.map((i) => i.numero);
      expect(numbers).toEqual([...numbers].sort().reverse());
      expect(all.data.every((i) => i.numero.startsWith('INV-'))).toBe(true);
      expect(all.data.some((i) => i.id === autreInventaire)).toBe(false);

      const one = (await get('?search=INV-001').expect(200)).body as Envelope<
        Inventory[]
      >;
      expect(one.data.map((i) => i.numero)).toEqual(['INV-001']);

      const byProduct = (await get('?search=riz').expect(200)).body as Envelope<
        Inventory[]
      >;
      expect(byProduct.data.length).toBeGreaterThan(0);

      const abandoned = (await get('?statut=ABANDONNE&limit=100').expect(200))
        .body as Envelope<Inventory[]>;
      expect(abandoned.data.every((i) => i.statut === 'ABANDONNE')).toBe(true);

      const page = (await get('?limit=2&page=2').expect(200)).body as Envelope<
        Inventory[]
      >;
      expect(page.data).toHaveLength(2);
      expect(page.meta?.total).toBe(all.data.length);
    });

    it('refuse un statut inconnu : 400', async () => {
      await get('?statut=BIZARRE').expect(400);
    });
  });
});
