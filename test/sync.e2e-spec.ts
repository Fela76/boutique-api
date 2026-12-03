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

    it('les types pas encore pris en charge sont refusés clairement', async () => {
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
      expect(result?.erreur).toContain('pas encore pris en charge');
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
