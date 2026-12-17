/**
 * O-01 : `POST /sync/push` de bout en bout sur une vraie base PostgreSQL. C'est ce qui garantit
 * « 0 perte, 0 doublon » : une opération rejouée ne s'applique jamais deux fois. Il touche au
 * stock et à l'argent. Jamais sur Neon : la base est vidée au démarrage.
 */
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { StockLedger } from '../src/modules/stock/stock-ledger';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';

interface Envelope<T> {
  success: boolean;
  data: T;
}
interface Result {
  opId: string;
  statut: 'APPLIQUEE' | 'A_VERIFIER' | 'REJETEE' | 'EN_ATTENTE';
  erreur: string | null;
  code: string | null;
}
interface Customer {
  dette: number;
}
interface Sale {
  id: string;
  vendeur: string;
  statut: string;
}

describe('Synchronisation — POST /sync/push (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let vendeurId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const SAVON = '00000000-0000-4000-8000-00000000d001';
  const EAU = '00000000-0000-4000-8000-00000000d002';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const push = (operations: object[], token = vendeur) =>
    request(server)
      .post('/api/v1/sync/push')
      .set(auth(token))
      .send({ operations });
  const results = async (
    operations: object[],
    token = vendeur,
  ): Promise<Result[]> =>
    data<{ resultats: Result[] }>(await push(operations, token).expect(200))
      .resultats;
  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );

  const saleOp = (
    extra: object = {},
    lignes: object[] = [{ productId: EAU, quantiteSaisie: 2 }],
  ) => {
    const id = randomUUID();
    return {
      opId: randomUUID(),
      type: 'sale.create',
      entityId: id,
      occurredAt: new Date().toISOString(),
      payload: { lignes, paiements: [{ moyen: 'ESPECES', montant: 2_000 }] },
      ...extra,
    };
  };

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return data<{ accessToken: string }>(res).accessToken;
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
    const ledger = app.get(StockLedger);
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
          identifiant: '622000111',
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId,
          nom: 'Aminata',
          identifiant: '622000222',
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    const users = await prisma.user.findMany({ where: { boutiqueId } });
    vendeurId = users.find((u) => u.identifiant === '622000222')?.id ?? '';
    const adminId = users.find((u) => u.identifiant === '622000111')?.id ?? '';
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.createMany({
      data: [
        {
          id: SAVON,
          boutiqueId,
          unitId: UNITE,
          nom: 'Savon Lux',
          prixVente: 2_500n,
          coutRevient: 1_000n,
        },
        {
          id: EAU,
          boutiqueId,
          unitId: UNITE,
          nom: 'Eau',
          prixVente: 1_000n,
          coutRevient: 400n,
        },
      ],
    });
    for (const productId of [SAVON, EAU]) {
      await prisma.$transaction((tx) =>
        ledger.record(tx, {
          boutiqueId,
          productId,
          type: 'RECEPTION',
          quantite: 50,
          userId: adminId,
          occurredAt: new Date(),
        }),
      );
    }
    admin = await login('622000111');
    vendeur = await login('622000222');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    await request(server)
      .post('/api/v1/sync/push')
      .send({ operations: [] })
      .expect(401);
  });

  describe('l’enveloppe', () => {
    it('refuse une liste vide, trop longue, ou une opération mal formée : 400', async () => {
      await push([]).expect(400);
      await push(Array.from({ length: 101 }, () => saleOp())).expect(400);
      await push([
        {
          opId: 'pas-un-uuid',
          type: 'sale.create',
          entityId: randomUUID(),
          occurredAt: new Date().toISOString(),
          payload: {},
        },
      ]).expect(400);
      await push([{ ...saleOp(), type: 'inconnu' }]).expect(400);
    });
  });

  describe('une vente envoyée par l’appareil', () => {
    it('est appliquée : la vente existe, le stock baisse', async () => {
      const before = await stockOf(EAU);
      const op = saleOp();

      const [result] = await results([op]);

      expect(result).toMatchObject({
        opId: op.opId,
        statut: 'APPLIQUEE',
        erreur: null,
      });
      const sale = data<Sale>(
        await request(server)
          .get(`/api/v1/sales/${op.entityId}`)
          .set(auth(vendeur))
          .expect(200),
      );
      expect(sale).toMatchObject({ id: op.entityId, vendeur: 'Aminata' });
      expect(await stockOf(EAU)).toBe(before - 2);
    });

    it('rejouée (même op_id) : même résultat, aucune vente en double, stock inchangé (SYN-02)', async () => {
      const op = saleOp();
      await results([op]);
      const before = await stockOf(EAU);

      const [again] = await results([op]);

      expect(again?.statut).toBe('APPLIQUEE');
      expect(await prisma.sale.count({ where: { id: op.entityId } })).toBe(1);
      expect(await stockOf(EAU)).toBe(before);
      expect(
        await prisma.syncOperation.count({ where: { opId: op.opId } }),
      ).toBe(1);
    });

    it('rejouée avec un autre op_id mais la même vente : toujours une seule vente', async () => {
      const op = saleOp();
      await results([op]);
      const before = await stockOf(EAU);

      await results([{ ...op, opId: randomUUID() }]);

      expect(await prisma.sale.count({ where: { id: op.entityId } })).toBe(1);
      expect(await stockOf(EAU)).toBe(before);
    });

    it('six envois simultanés de la même opération : une seule vente, jamais de perte', async () => {
      const op = saleOp();
      const before = await stockOf(EAU);

      const all = await Promise.all(
        Array.from({ length: 6 }, () => results([op])),
      );

      for (const [r] of all) {
        expect(['APPLIQUEE', 'EN_ATTENTE']).toContain(r?.statut);
      }
      expect(await prisma.sale.count({ where: { id: op.entityId } })).toBe(1);
      expect(await stockOf(EAU)).toBe(before - 2);
      const [final] = await results([op]);
      expect(final?.statut).toBe('APPLIQUEE');
    });

    it('rend le stock négatif : la vente est gardée, résultat A_VERIFIER, anomalie créée (SYN-07)', async () => {
      const op = saleOp({}, [{ productId: SAVON, quantiteSaisie: 80 }]);
      op.payload.paiements = [{ moyen: 'ESPECES', montant: 200_000 }];

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect(await prisma.sale.count({ where: { id: op.entityId } })).toBe(1);
      expect(
        await prisma.anomaly.count({
          where: {
            entityId: op.entityId,
            type: 'STOCK_NEGATIF',
            resolu: false,
          },
        }),
      ).toBe(1);
      // Rejouée : même verdict, pas de seconde anomalie.
      const [again] = await results([op]);
      expect(again?.statut).toBe('A_VERIFIER');
      expect(
        await prisma.anomaly.count({ where: { entityId: op.entityId } }),
      ).toBe(1);
    });

    it('l’heure réelle de la vente est gardée', async () => {
      const op = saleOp({ occurredAt: '2026-12-01T18:30:00.000Z' });
      await results([op]);

      const row = await prisma.sale.findUniqueOrThrow({
        where: { id: op.entityId },
      });
      expect(row.occurredAt.toISOString()).toBe('2026-12-01T18:30:00.000Z');
    });
  });

  describe('plusieurs opérations dans l’ordre', () => {
    it('client créé, vente à crédit, remboursement : tout est appliqué, la dette est juste', async () => {
      const customerId = randomUUID();
      const saleId = randomUUID();
      const out = await results([
        {
          opId: randomUUID(),
          type: 'customer.create',
          entityId: customerId,
          occurredAt: new Date().toISOString(),
          payload: { nom: 'Mariam Camara', telephone: '622 11 22 33' },
        },
        {
          opId: randomUUID(),
          type: 'sale.create',
          entityId: saleId,
          occurredAt: new Date().toISOString(),
          payload: {
            customerId,
            lignes: [{ productId: EAU, quantiteSaisie: 5 }],
            paiements: [{ moyen: 'ESPECES', montant: 1_000 }],
          },
        },
      ]);
      const [paid] = await results(
        [
          {
            opId: randomUUID(),
            type: 'customer.payment',
            entityId: customerId,
            occurredAt: new Date().toISOString(),
            payload: { montant: 1_500, moyen: 'ORANGE_MONEY' },
          },
        ],
        admin,
      );

      expect([...out, paid].map((r) => r?.statut)).toEqual([
        'APPLIQUEE',
        'APPLIQUEE',
        'APPLIQUEE',
      ]);
      // Admin lit la dette : 5 000 − 1 000 payés − 1 500 remboursés.
      const customer = data<Customer>(
        await request(server)
          .get(`/api/v1/customers/${customerId}`)
          .set(auth(admin))
          .expect(200),
      );
      expect(customer.dette).toBe(2_500);
    });

    it('une opération refusée n’empêche pas les suivantes', async () => {
      const bad = { ...saleOp(), payload: { lignes: [], paiements: [] } };
      const good = saleOp();

      const out = await results([bad, good]);

      expect(out.map((r) => r.statut)).toEqual(['REJETEE', 'APPLIQUEE']);
    });
  });

  describe('refus définitifs (REJETEE)', () => {
    it('un corps invalide : motif en clair, rejeu = même verdict', async () => {
      const op = {
        ...saleOp(),
        payload: { lignes: [{ productId: 'x' }], paiements: [] },
      };

      const [first] = await results([op]);
      const [again] = await results([op]);

      expect(first?.statut).toBe('REJETEE');
      expect(first?.erreur).toBeTruthy();
      expect(again).toEqual(first);
      expect(await prisma.sale.count({ where: { id: op.entityId } })).toBe(0);
    });

    it('un produit désactivé ou inconnu : la vente est refusée, rien n’est écrit', async () => {
      const op = saleOp({}, [{ productId: randomUUID(), quantiteSaisie: 1 }]);

      const [result] = await results([op]);

      expect(result?.statut).toBe('REJETEE');
      expect(await prisma.sale.count({ where: { id: op.entityId } })).toBe(0);
    });

    it('un vendeur ne peut pas annuler une vente (SYN-10) ni envoyer les opérations d’un autre', async () => {
      const sale = saleOp();
      await results([sale]);

      const [cancel, foreign] = await results([
        {
          opId: randomUUID(),
          type: 'sale.cancel',
          entityId: sale.entityId,
          occurredAt: new Date().toISOString(),
          payload: { motif: 'Erreur' },
        },
        { ...saleOp(), userId: randomUUID() },
      ]);

      expect(cancel?.statut).toBe('REJETEE');
      expect(foreign?.statut).toBe('REJETEE');
      expect(
        (await prisma.sale.findUniqueOrThrow({ where: { id: sale.entityId } }))
          .statut,
      ).toBe('VALIDEE');
    });

    it('un produit envoyé sans nom ni prix est refusé', async () => {
      const [result] = await results(
        [
          {
            opId: randomUUID(),
            type: 'product.create',
            entityId: randomUUID(),
            occurredAt: new Date().toISOString(),
            payload: {},
          },
        ],
        admin,
      );

      expect(result?.statut).toBe('REJETEE');
    });
  });

  describe('une vente déjà encaissée hors ligne, et la boutique a changé entre-temps (SYN-07)', () => {
    let produit = '';
    let carton = '';

    /** Le vendeur a encaissé `paye` pour un savon affiché `prix` sur son téléphone. */
    const vente = (
      prix: number,
      paye = prix,
      extra: object = {},
      ligne: object = {},
    ) => ({
      opId: randomUUID(),
      type: 'sale.create',
      entityId: randomUUID(),
      occurredAt: new Date().toISOString(),
      payload: {
        lignes: [
          {
            productId: produit,
            quantiteSaisie: 1,
            prixUnitaire: prix,
            ...ligne,
          },
        ],
        paiements: [{ moyen: 'ESPECES', montant: paye }],
        ...extra,
      },
    });
    const saleOf = (id: string) =>
      prisma.sale.findUniqueOrThrow({ where: { id } });
    const flagsOf = async (id: string) =>
      (await prisma.anomaly.findMany({ where: { entityId: id } }))
        .map((a) => a.type)
        .sort();

    beforeEach(async () => {
      produit = randomUUID();
      carton = randomUUID();
      await prisma.product.create({
        data: {
          id: produit,
          boutiqueId,
          unitId: UNITE,
          nom: `Savon ${produit}`,
          prixVente: 5_000n,
        },
      });
      await prisma.productPackaging.create({
        data: {
          id: carton,
          boutiqueId,
          productId: produit,
          nom: 'Carton',
          quantiteBase: 24,
          prixVente: 100_000n,
        },
      });
      const owner = await prisma.user.findFirstOrThrow({
        where: { boutiqueId, role: 'ADMIN' },
      });
      await prisma.$transaction((tx) =>
        app.get(StockLedger).record(tx, {
          boutiqueId,
          productId: produit,
          type: 'RECEPTION',
          quantite: 500,
          userId: owner.id,
          occurredAt: new Date(),
        }),
      );
    });

    const setPrice = (prixVente: bigint) =>
      prisma.product.update({ where: { id: produit }, data: { prixVente } });
    const setMinimum = (prixMin: bigint) =>
      prisma.product.update({ where: { id: produit }, data: { prixMin } });

    it('rien n’a changé : appliquée, sans alerte', async () => {
      const op = vente(5_000);
      const [result] = await results([op]);

      expect(result?.statut).toBe('APPLIQUEE');
      expect(await flagsOf(op.entityId)).toEqual([]);
    });

    it('le prix indicatif a changé, sans minimum : rien à vérifier', async () => {
      await setPrice(6_000n);
      const op = vente(5_000);
      const [result] = await results([op]);
      expect(result?.statut).toBe('APPLIQUEE');
      expect(await flagsOf(op.entityId)).toEqual([]);
    });

    it('vendu sous le prix minimum : la vente garde les 5 000 payés, à vérifier', async () => {
      await setMinimum(5_500n);
      const op = vente(5_000);

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect(await saleOf(op.entityId)).toMatchObject({
        total: 5_000n,
        montantRegle: 5_000n,
        resteDu: 0n,
      });
      expect(await flagsOf(op.entityId)).toEqual(['PRIX_DIFFERENT']);
    });

    it('vendu au-dessus du minimum : rien à vérifier', async () => {
      await setMinimum(4_000n);
      const op = vente(5_000);

      const [result] = await results([op]);

      expect(result?.statut).toBe('APPLIQUEE');
      expect((await saleOf(op.entityId)).total).toBe(5_000n);
    });

    it('avec un client et un prix qui a monté : aucune dette inventée', async () => {
      const client = await prisma.customer.create({
        data: { id: randomUUID(), boutiqueId, nom: 'Mamadou' },
      });
      await setMinimum(5_500n);
      const op = vente(5_000, 5_000, { customerId: client.id });

      await results([op]);

      expect((await saleOf(op.entityId)).resteDu).toBe(0n);
    });

    it('carton vendu sous son minimum : le prix payé est gardé, à vérifier', async () => {
      await prisma.productPackaging.update({
        where: { id: carton },
        data: { prixMin: 110_000n },
      });
      const op = vente(100_000, 100_000, {}, { packagingId: carton });

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect((await saleOf(op.entityId)).total).toBe(100_000n);
      expect(await stockOf(produit)).toBe(476);
    });

    it('le produit a été désactivé : vente acceptée, stock baissé, à vérifier', async () => {
      await prisma.product.update({
        where: { id: produit },
        data: { actif: false },
      });
      const op = vente(5_000);

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect(await stockOf(produit)).toBe(499);
      expect(await flagsOf(op.entityId)).toEqual(['PRODUIT_DESACTIVE']);
    });

    it('le carton a été désactivé : vente acceptée, à vérifier', async () => {
      await prisma.productPackaging.update({
        where: { id: carton },
        data: { actif: false },
      });
      const op = vente(100_000, 100_000, {}, { packagingId: carton });

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect(await flagsOf(op.entityId)).toEqual(['PRODUIT_DESACTIVE']);
    });

    it('le client a été désactivé : la vente à crédit est acceptée, à vérifier', async () => {
      const client = await prisma.customer.create({
        data: { id: randomUUID(), boutiqueId, nom: 'Fanta', actif: false },
      });
      const op = vente(5_000, 2_000, { customerId: client.id });

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect((await saleOf(op.entityId)).resteDu).toBe(3_000n);
      expect(await flagsOf(op.entityId)).toEqual(['MODIFICATION_CONCURRENTE']);
    });

    it('le plafond de remise a baissé : la remise déjà accordée est gardée, à vérifier', async () => {
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { plafondRemisePct: 0 },
      });
      const op = vente(5_000, 4_500, { remise: 500 });

      const [result] = await results([op]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect((await saleOf(op.entityId)).total).toBe(4_500n);
      expect(await flagsOf(op.entityId)).toEqual(['PRIX_DIFFERENT']);
    });

    it('rejouée : même verdict, une seule vente, une seule alerte', async () => {
      await setMinimum(5_500n);
      const op = vente(5_000);
      await results([op]);

      const [again] = await results([op]);
      await results([{ ...op, opId: randomUUID() }]);

      expect(again?.statut).toBe('A_VERIFIER');
      expect(await flagsOf(op.entityId)).toEqual(['PRIX_DIFFERENT']);
      expect(await stockOf(produit)).toBe(499);
    });

    it('la route de vente normale refuse au vendeur un prix sous le minimum', async () => {
      await setMinimum(5_500n);
      await request(server)
        .post('/api/v1/sales')
        .set(auth(vendeur))
        .send({
          lignes: [{ productId: produit, quantiteSaisie: 1, prixUnitaire: 1 }],
          paiements: [{ moyen: 'ESPECES', montant: 1 }],
        })
        .expect(403);
    });

    it('une correction de stock faite lundi reste datée de lundi', async () => {
      const [result] = await results(
        [
          {
            opId: randomUUID(),
            type: 'stock.correction',
            entityId: produit,
            occurredAt: '2026-01-05T10:00:00.000Z',
            payload: {
              productId: produit,
              quantiteComptee: 480,
              motif: 'COMPTAGE',
            },
          },
        ],
        admin,
      );

      expect(result?.statut).toBe('APPLIQUEE');
      const movement = await prisma.stockMovement.findFirstOrThrow({
        where: { productId: produit, type: 'CORRECTION' },
      });
      expect(movement.occurredAt.toISOString()).toBe(
        '2026-01-05T10:00:00.000Z',
      );
    });

    it('une sortie de stock faite lundi reste datée de lundi ; une horloge en avance est ramenée à maintenant', async () => {
      const sortie = (occurredAt: string) => ({
        opId: randomUUID(),
        type: 'stock.exit',
        entityId: produit,
        occurredAt,
        payload: {
          productId: produit,
          quantite: 1,
          motif: 'PRODUIT_ENDOMMAGE',
        },
      });
      await results(
        [
          sortie('2026-01-05T10:00:00.000Z'),
          sortie('2099-01-01T00:00:00.000Z'),
        ],
        admin,
      );

      const movements = await prisma.stockMovement.findMany({
        where: { productId: produit, type: 'SORTIE' },
        orderBy: { occurredAt: 'asc' },
      });
      expect(movements).toHaveLength(2);
      expect(movements[0]?.occurredAt.toISOString()).toBe(
        '2026-01-05T10:00:00.000Z',
      );
      expect(movements[1]?.occurredAt.getTime()).toBeLessThanOrEqual(
        Date.now(),
      );
    });
  });

  describe('stock et achats faits hors ligne', () => {
    const LUNDI = '2026-01-05T10:00:00.000Z';
    const op = (type: string, entityId: string, payload: object) => ({
      opId: randomUUID(),
      type,
      entityId,
      occurredAt: LUNDI,
      payload,
    });
    const achatOp = (id = randomUUID(), ligne = randomUUID()) =>
      op('purchase.create', id, {
        id,
        date: '2026-01-05',
        lignes: [
          {
            id: ligne,
            productId: SAVON,
            nbConditionnements: 10,
            coutConditionnement: 1_000,
          },
        ],
      });

    it('un achat garde l’identifiant et les lignes créés sur l’appareil, et sa date réelle', async () => {
      const id = randomUUID();
      const ligne = randomUUID();
      const [result] = await results([achatOp(id, ligne)], admin);

      expect(result?.statut).toBe('APPLIQUEE');
      const achat = await prisma.purchase.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      expect(achat.occurredAt.toISOString()).toBe(LUNDI);
      expect(achat.items.map((i) => i.id)).toEqual([ligne]);
    });

    it('le même achat envoyé sous deux op_id : un seul achat', async () => {
      const id = randomUUID();
      const ligne = randomUUID();
      const sent = await results(
        [achatOp(id, ligne), achatOp(id, ligne)],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await prisma.purchase.count({ where: { id } })).toBe(1);
      expect(
        await prisma.purchaseItem.count({ where: { purchaseId: id } }),
      ).toBe(1);
    });

    it('acheter puis recevoir sans avoir revu le serveur : le stock monte de ce qui est reçu', async () => {
      const id = randomUUID();
      const ligne = randomUUID();
      const avant = await stockOf(SAVON);
      const sent = await results(
        [
          achatOp(id, ligne),
          op('purchase.receive', id, {
            date: '2026-01-05',
            lignes: [{ purchaseItemId: ligne, quantite: 4 }],
          }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(SAVON)).toBe(avant + 4);
    });

    it('payer un achat précis, rejoué : un seul paiement, daté du jour où il a été fait', async () => {
      const id = randomUUID();
      const paiement = op('purchase.payment', id, {
        montant: 3_000,
        moyen: 'ESPECES',
      });
      await results([achatOp(id), paiement], admin);
      const [rejoue] = await results([paiement], admin);

      expect(rejoue?.statut).toBe('APPLIQUEE');
      const paiements = await prisma.supplierPayment.findMany({
        where: { purchaseId: id },
      });
      expect(paiements).toHaveLength(1);
      expect(paiements[0]?.occurredAt.toISOString()).toBe(LUNDI);
    });

    it('payer plus que le reste dû d’un achat : refusé, rien n’est écrit', async () => {
      const id = randomUUID();
      const sent = await results(
        [
          achatOp(id),
          op('purchase.payment', id, { montant: 999_999, moyen: 'ESPECES' }),
        ],
        admin,
      );

      expect(sent[1]?.statut).toBe('REJETEE');
      expect(sent[1]?.code).toBe('PAYMENT_EXCEEDS_DEBT');
      expect(
        await prisma.supplierPayment.count({ where: { purchaseId: id } }),
      ).toBe(0);
    });

    it('un vendeur ne peut pas payer un achat', async () => {
      const [result] = await results([
        op('purchase.payment', randomUUID(), { montant: 1, moyen: 'ESPECES' }),
      ]);
      expect(result?.statut).toBe('REJETEE');
    });

    it('payer un fournisseur : daté du jour où il a été fait', async () => {
      const supplier = await prisma.supplier.create({
        data: { id: randomUUID(), boutiqueId, nom: 'Madina' },
      });
      const id = randomUUID();
      const achat = achatOp(id);
      const sent = await results(
        [
          { ...achat, payload: { ...achat.payload, supplierId: supplier.id } },
          op('supplier.payment', supplier.id, {
            montant: 4_000,
            moyen: 'ESPECES',
          }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      const paiement = await prisma.supplierPayment.findFirstOrThrow({
        where: { supplierId: supplier.id },
      });
      expect(paiement.occurredAt.toISOString()).toBe(LUNDI);
    });

    it('une sortie porte l’identifiant de l’appareil : envoyée sous deux op_id, le stock ne baisse qu’une fois', async () => {
      const id = randomUUID();
      const sortie = () =>
        op('stock.exit', SAVON, {
          id,
          productId: SAVON,
          quantite: 2,
          motif: 'PRODUIT_ENDOMMAGE',
        });
      const avant = await stockOf(SAVON);
      const sent = await results([sortie(), sortie()], admin);

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(SAVON)).toBe(avant - 2);
      expect(await prisma.stockMovement.count({ where: { id } })).toBe(1);
    });
  });

  describe('produits et contacts faits hors ligne', () => {
    const LUNDI = '2026-01-05T10:00:00.000Z';
    const op = (
      type: string,
      entityId: string,
      payload: object,
      occurredAt: string = new Date().toISOString(),
    ) => ({ opId: randomUUID(), type, entityId, occurredAt, payload });
    const produitOp = (id: string, extra: object = {}) =>
      op('product.create', id, {
        nom: `Riz ${id.slice(0, 6)}`,
        unitId: UNITE,
        prixVente: 9_000,
        ...extra,
      });
    const creer = async (extra: object = {}): Promise<string> => {
      const id = randomUUID();
      const [result] = await results([produitOp(id, extra)], admin);
      expect(result?.statut).toBe('APPLIQUEE');
      return id;
    };
    const anomalies = (entityId: string) =>
      prisma.anomaly.findMany({ where: { boutiqueId, entityId } });

    it('un produit garde l’identifiant de l’appareil, et se vend dans le même envoi', async () => {
      const id = randomUUID();
      const sent = await results(
        [
          produitOp(id),
          {
            ...saleOp(),
            payload: {
              lignes: [
                { productId: id, quantiteSaisie: 1, prixUnitaire: 9_000 },
              ],
              paiements: [{ moyen: 'ESPECES', montant: 9_000 }],
            },
          },
        ],
        admin,
      );

      expect(sent[0]?.statut).toBe('APPLIQUEE');
      expect(['APPLIQUEE', 'A_VERIFIER']).toContain(sent[1]?.statut);
      expect(await prisma.saleItem.count({ where: { productId: id } })).toBe(1);
    });

    it('le même produit envoyé sous deux op_id : un seul produit', async () => {
      const id = randomUUID();
      const sent = await results([produitOp(id), produitOp(id)], admin);

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await prisma.product.count({ where: { id } })).toBe(1);
    });

    it('un vendeur ne crée pas de produit', async () => {
      const id = randomUUID();
      const [result] = await results([produitOp(id)], vendeur);

      expect(result?.statut).toBe('REJETEE');
      expect(await prisma.product.count({ where: { id } })).toBe(0);
    });

    it('un code-barres pris entre-temps : le produit est créé sans code, et signalé', async () => {
      await creer({ codeBarres: '6001112223334' });
      const id = randomUUID();
      const [result] = await results(
        [produitOp(id, { codeBarres: '6001112223334' })],
        admin,
      );

      expect(result?.statut).toBe('A_VERIFIER');
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.codeBarres).toBeNull();
      expect((await anomalies(id)).map((a) => a.type)).toEqual([
        'CODE_BARRES_EN_DOUBLE',
      ]);
    });

    it('modifier un code-barres vers un code pris : le reste passe, le code non', async () => {
      await creer({ codeBarres: '6001112223341' });
      const id = await creer();
      const [result] = await results(
        [
          op('product.update', id, {
            prixVente: 9_500,
            codeBarres: '6001112223341',
            avant: { prixVente: 9_000, codeBarres: null },
          }),
        ],
        admin,
      );

      expect(result?.statut).toBe('A_VERIFIER');
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.prixVente).toBe(9_500n);
      expect(produit.codeBarres).toBeNull();
    });

    it('un prix changé hors ligne, sans personne d’autre : appliqué sans signalement', async () => {
      const id = await creer();
      const [result] = await results(
        [
          op(
            'product.update',
            id,
            { prixVente: 12_000, avant: { prixVente: 9_000 } },
            LUNDI,
          ),
        ],
        admin,
      );

      expect(result?.statut).toBe('APPLIQUEE');
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.prixVente).toBe(12_000n);
    });

    it('le même prix changé ailleurs après : le plus récent reste, et c’est signalé', async () => {
      const id = await creer();
      await prisma.product.update({
        where: { id },
        data: { prixVente: 11_000 },
      });
      const [result] = await results(
        [
          op(
            'product.update',
            id,
            { prixVente: 12_000, avant: { prixVente: 9_000 } },
            LUNDI,
          ),
        ],
        admin,
      );

      expect(result?.statut).toBe('A_VERIFIER');
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.prixVente).toBe(11_000n);
      const [anomalie] = await anomalies(id);
      expect(anomalie?.type).toBe('MODIFICATION_CONCURRENTE');
      expect(anomalie?.message).toContain('prix de vente');
      expect(anomalie?.message).toContain('11000');
    });

    it('le même prix changé ailleurs avant : la modification de l’appareil gagne', async () => {
      const id = await creer();
      await prisma.product.update({
        where: { id },
        data: { prixVente: 11_000, updatedAt: new Date(LUNDI) },
      });
      const [result] = await results(
        [
          op('product.update', id, {
            prixVente: 12_000,
            avant: { prixVente: 9_000 },
          }),
        ],
        admin,
      );

      expect(result?.statut).toBe('A_VERIFIER');
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.prixVente).toBe(12_000n);
    });

    it('les conditionnements gardent l’identifiant de l’appareil, même rejoués', async () => {
      const id = await creer();
      const sac = randomUUID();
      const lignes = () =>
        op('product.packagings', id, {
          conditionnements: [
            { nouvelId: sac, nom: 'Sac', quantiteBase: 50, prixVente: 400_000 },
          ],
        });
      const sent = await results([lignes(), lignes()], admin);

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      const rows = await prisma.productPackaging.findMany({
        where: { productId: id },
      });
      expect(rows.map((r) => [r.id, r.actif])).toEqual([[sac, true]]);
    });

    it('une catégorie déjà créée ailleurs sous le même nom : le produit la rejoint', async () => {
      const existante = randomUUID();
      await prisma.category.create({
        data: { id: existante, boutiqueId, nom: 'Céréales' },
      });
      const locale = randomUUID();
      const id = randomUUID();
      const sent = await results(
        [
          op('category.create', locale, { nom: 'cereales' }),
          produitOp(id, { categoryId: locale }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await prisma.category.count({ where: { id: locale } })).toBe(0);
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.categoryId).toBe(existante);
    });

    it('une unité créée sur l’appareil, puis un produit dans cette unité', async () => {
      const unite = randomUUID();
      const id = randomUUID();
      const sent = await results(
        [
          op('unit.create', unite, { nom: 'Bassine', decimale: false }),
          produitOp(id, { unitId: unite }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      const produit = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(produit.unitId).toBe(unite);
    });

    it('une catégorie renommée hors ligne', async () => {
      const id = randomUUID();
      const sent = await results(
        [
          op('category.create', id, { nom: 'Quincaille' }),
          op('category.update', id, {
            nom: 'Quincaillerie',
            avant: { nom: 'Quincaille' },
          }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      const row = await prisma.category.findUniqueOrThrow({ where: { id } });
      expect(row.nom).toBe('Quincaillerie');
    });

    it('un fournisseur créé, modifié puis cité par un achat, dans le même envoi', async () => {
      const id = randomUUID();
      const achat = randomUUID();
      const sent = await results(
        [
          op('supplier.create', id, { nom: 'Grossiste Bah' }),
          op('supplier.update', id, {
            quartier: 'Madina',
            avant: { quartier: null },
          }),
          op('purchase.create', achat, {
            id: achat,
            supplierId: id,
            date: '2026-01-05',
            lignes: [
              {
                productId: SAVON,
                nbConditionnements: 2,
                coutConditionnement: 1_000,
              },
            ],
          }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual([
        'APPLIQUEE',
        'APPLIQUEE',
        'APPLIQUEE',
      ]);
      const row = await prisma.supplier.findUniqueOrThrow({ where: { id } });
      expect(row.quartier).toBe('Madina');
    });

    it('un client modifié hors ligne, puis désactivé', async () => {
      const id = randomUUID();
      const sent = await results(
        [
          op('customer.create', id, { nom: 'Mariama' }),
          op('customer.update', id, {
            quartier: 'Ratoma',
            avant: { quartier: null },
          }),
          op('customer.update', id, { actif: false, avant: { actif: true } }),
        ],
        admin,
      );

      expect(sent.map((r) => r.statut)).toEqual([
        'APPLIQUEE',
        'APPLIQUEE',
        'APPLIQUEE',
      ]);
      const row = await prisma.customer.findUniqueOrThrow({ where: { id } });
      expect([row.quartier, row.actif]).toEqual(['Ratoma', false]);
    });
  });

  describe('opérations de l’admin', () => {
    it('l’admin envoie une vente faite par un vendeur : elle est attribuée au vendeur', async () => {
      const op = saleOp({ userId: vendeurId });

      const [result] = await results([op], admin);

      expect(result?.statut).toBe('APPLIQUEE');
      const sale = data<Sale>(
        await request(server)
          .get(`/api/v1/sales/${op.entityId}`)
          .set(auth(admin))
          .expect(200),
      );
      expect(sale.vendeur).toBe('Aminata');
    });

    it('annulation : appliquée, rejouée avec un autre op_id = déjà annulée, stock remis une seule fois (SYN-11)', async () => {
      const sale = saleOp();
      await results([sale]);
      const before = await stockOf(EAU);
      const cancel = () => ({
        opId: randomUUID(),
        type: 'sale.cancel',
        entityId: sale.entityId,
        occurredAt: new Date().toISOString(),
        payload: { motif: 'Erreur de saisie' },
      });

      const [first] = await results([cancel()], admin);
      const [second] = await results([cancel()], admin);

      expect(first?.statut).toBe('APPLIQUEE');
      expect(second?.statut).toBe('APPLIQUEE');
      expect(
        (await prisma.sale.findUniqueOrThrow({ where: { id: sale.entityId } }))
          .statut,
      ).toBe('ANNULEE');
      expect(await stockOf(EAU)).toBe(before + 2);
    });

    it('un remboursement au-dessus de la dette est accepté mais à vérifier (SYN-12)', async () => {
      const customerId = randomUUID();
      await results([
        {
          opId: randomUUID(),
          type: 'customer.create',
          entityId: customerId,
          occurredAt: new Date().toISOString(),
          payload: { nom: 'Petit Débiteur' },
        },
      ]);

      const [result] = await results(
        [
          {
            opId: randomUUID(),
            type: 'customer.payment',
            entityId: customerId,
            occurredAt: new Date().toISOString(),
            payload: { montant: 9_000, moyen: 'ESPECES' },
          },
        ],
        admin,
      );

      expect(result?.statut).toBe('A_VERIFIER');
      expect(
        await prisma.customerPayment.count({ where: { customerId } }),
      ).toBe(1);
      expect(
        await prisma.anomaly.count({
          where: { type: 'DETTE_NEGATIVE', resolu: false },
        }),
      ).toBeGreaterThan(0);
    });

    it('un client avec un téléphone déjà pris est créé mais à vérifier', async () => {
      const [result] = await results([
        {
          opId: randomUUID(),
          type: 'customer.create',
          entityId: randomUUID(),
          occurredAt: new Date().toISOString(),
          payload: { nom: 'Mariam bis', telephone: '+224622112233' },
        },
      ]);

      expect(result?.statut).toBe('A_VERIFIER');
      expect(
        await prisma.anomaly.count({ where: { type: 'TELEPHONE_EN_DOUBLE' } }),
      ).toBe(1);
    });

    it('une dépense saisie hors ligne est appliquée une seule fois (identifiant de l’appareil)', async () => {
      const categoryId = randomUUID();
      await prisma.expenseCategory.create({
        data: { id: categoryId, boutiqueId, nom: 'Loyer' },
      });
      const op = {
        opId: randomUUID(),
        type: 'expense.create',
        entityId: randomUUID(),
        occurredAt: new Date().toISOString(),
        payload: {
          categoryId,
          montant: 150_000,
          moyen: 'ESPECES',
          date: '2026-12-02',
          description: 'Loyer',
        },
      };

      const [first] = await results([op], admin);
      const [again] = await results([{ ...op, opId: randomUUID() }], admin);
      const [seller] = await results([
        { ...op, opId: randomUUID(), entityId: randomUUID() },
      ]);

      expect(first?.statut).toBe('APPLIQUEE');
      expect(again?.statut).toBe('APPLIQUEE');
      expect(await prisma.expense.count({ where: { id: op.entityId } })).toBe(
        1,
      );
      // Un vendeur ne peut pas saisir de dépense (SYN-10).
      expect(seller?.statut).toBe('REJETEE');
    });

    it('une correction de stock envoyée par l’admin est appliquée une seule fois', async () => {
      const op = {
        opId: randomUUID(),
        type: 'stock.correction',
        entityId: SAVON,
        occurredAt: new Date().toISOString(),
        payload: { productId: SAVON, quantiteComptee: 33, motif: 'COMPTAGE' },
      };

      const [first] = await results([op], admin);
      await results([op], admin);

      expect(first?.statut).toBe('APPLIQUEE');
      expect(await stockOf(SAVON)).toBe(33);
      expect(
        await prisma.stockMovement.count({
          where: { productId: SAVON, type: 'CORRECTION' },
        }),
      ).toBe(1);
    });
  });
});
