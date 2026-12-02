/**
 * S-09 : les paiements aux fournisseurs de bout en bout, sur une vraie base
 * PostgreSQL. Ils touchent à l'argent : le reste dû ne doit jamais devenir négatif.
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
  numero: string;
  totalMarchandise: number;
  paye: number;
  resteDu: number;
  statutPaiement: string;
  paiements: { montant: number; moyen: string }[];
}

interface SupplierResult {
  fournisseur: { id: string; dette: number };
  repartition: {
    purchaseId: string | null;
    numero: string | null;
    montant: number;
  }[];
}

describe('Paiements aux fournisseurs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const PRODUIT = '00000000-0000-4000-8000-00000000d001';
  const FOURNISSEURS = [1, 2, 3, 4, 5, 6].map(
    (n) => `00000000-0000-4000-8000-00000000f0${String(n).padStart(2, '0')}`,
  ) as [string, string, string, string, string, string];
  const VOISIN = '00000000-0000-4000-8000-00000000f0ff';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const payPurchase = (id: string, body: object, token = admin) =>
    request(server)
      .post(`/api/v1/purchases/${id}/payments`)
      .set(auth(token))
      .send(body);
  const paySupplier = (id: string, body: object, token = admin) =>
    request(server)
      .post(`/api/v1/suppliers/${id}/payments`)
      .set(auth(token))
      .send(body);
  const purchaseOf = async (id: string): Promise<Purchase> =>
    (
      (
        await request(server)
          .get(`/api/v1/purchases/${id}`)
          .set(auth(admin))
          .expect(200)
      ).body as Envelope<Purchase>
    ).data;
  const debtOf = async (supplierId: string): Promise<number> =>
    (
      (
        await request(server)
          .get(`/api/v1/suppliers/${supplierId}`)
          .set(auth(admin))
          .expect(200)
      ).body as Envelope<{ dette: number }>
    ).data.dette;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;
  const pay = (montant: number, moyen = 'ESPECES') => ({ montant, moyen });

  /** Un achat créé par l'API, éventuellement avec un paiement initial. */
  async function createPurchase(
    supplierId: string | null,
    total: number,
    date: string,
    initial?: number,
  ): Promise<Purchase> {
    const res = await request(server)
      .post('/api/v1/purchases')
      .set(auth(admin))
      .send({
        date,
        ...(supplierId !== null ? { supplierId } : {}),
        lignes: [
          {
            productId: PRODUIT,
            nbConditionnements: 1,
            coutConditionnement: total,
          },
        ],
        ...(initial !== undefined
          ? { paiement: { montant: initial, moyen: 'ESPECES' } }
          : {}),
      })
      .expect(201);
    return (res.body as Envelope<Purchase>).data;
  }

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
    adminUserId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: ADMIN_ID },
      })
    ).id;
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.create({
      data: {
        id: PRODUIT,
        boutiqueId,
        unitId,
        nom: 'Savon Lux',
        prixVente: 2_000n,
      },
    });
    await prisma.supplier.createMany({
      data: [
        ...FOURNISSEURS.map((id, n) => ({
          id,
          boutiqueId,
          nom: `Fournisseur ${n + 1}`,
        })),
        { id: VOISIN, boutiqueId: autre.id, nom: 'Fournisseur voisin' },
      ],
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session, puis suppliers.manage : le vendeur n’y a pas droit', async () => {
    const id = '00000000-0000-4000-8000-0000000fffff';
    await request(server)
      .post(`/api/v1/purchases/${id}/payments`)
      .send(pay(1))
      .expect(401);
    await payPurchase(id, pay(1), vendeur).expect(403);
    await paySupplier(id, pay(1), vendeur).expect(403);
  });

  describe('POST /purchases/:id/payments', () => {
    let purchase: Purchase;

    beforeAll(async () => {
      purchase = await createPurchase(FOURNISSEURS[0], 1_000_000, '2026-12-01');
    });

    it('un paiement partiel réduit le reste dû et passe l’achat à « partiel »', async () => {
      const res = await payPurchase(
        purchase.id,
        pay(400_000, 'ORANGE_MONEY'),
      ).expect(200);
      const body = (res.body as Envelope<Purchase>).data;

      expect(body).toMatchObject({
        paye: 400_000,
        resteDu: 600_000,
        statutPaiement: 'PARTIEL',
        paiements: [{ montant: 400_000, moyen: 'ORANGE_MONEY' }],
      });
    });

    it('la dette du fournisseur diminue d’autant', async () => {
      expect(await debtOf(FOURNISSEURS[0])).toBe(600_000);
    });

    it('le paiement garde son auteur et son fournisseur', async () => {
      const payment = await prisma.supplierPayment.findFirstOrThrow({
        where: { purchaseId: purchase.id },
      });

      expect(payment).toMatchObject({
        userId: adminUserId,
        supplierId: FOURNISSEURS[0],
        boutiqueId,
        moyen: 'ORANGE_MONEY',
      });
    });

    it('plus que le reste dû est refusé avec le reste dû exact, rien n’est écrit', async () => {
      const res = await payPurchase(purchase.id, pay(600_001)).expect(422);

      expect(code(res)).toBe('PAYMENT_EXCEEDS_DEBT');
      expect((res.body as ErrorBody).error.details).toEqual({
        resteDu: 600_000,
      });
      expect((await purchaseOf(purchase.id)).paye).toBe(400_000);
    });

    it('payer exactement le reste solde l’achat ; le payer encore est refusé', async () => {
      const res = await payPurchase(purchase.id, pay(600_000)).expect(200);

      expect((res.body as Envelope<Purchase>).data).toMatchObject({
        paye: 1_000_000,
        resteDu: 0,
        statutPaiement: 'PAYE',
      });
      const again = await payPurchase(purchase.id, pay(1)).expect(422);
      expect((again.body as ErrorBody).error.details).toEqual({ resteDu: 0 });
      expect(await debtOf(FOURNISSEURS[0])).toBe(0);
    });

    it('le paiement fait à l’achat compte dans le reste dû', async () => {
      const withInitial = await createPurchase(
        FOURNISSEURS[1],
        1_000_000,
        '2026-12-01',
        300_000,
      );

      const res = await payPurchase(withInitial.id, pay(800_000)).expect(422);

      expect((res.body as ErrorBody).error.details).toEqual({
        resteDu: 700_000,
      });
    });

    it('un achat sans fiche fournisseur se paie aussi', async () => {
      const anonymous = await createPurchase(null, 50_000, '2026-12-01');

      const res = await payPurchase(anonymous.id, pay(50_000)).expect(200);

      expect((res.body as Envelope<Purchase>).data.statutPaiement).toBe('PAYE');
    });

    it('cinq paiements simultanés de 300 000 sur 1 000 000 : trois passent, jamais plus que le reste dû', async () => {
      const racing = await createPurchase(
        FOURNISSEURS[2],
        1_000_000,
        '2026-12-01',
      );

      const results = await Promise.all(
        Array.from({ length: 5 }, () => payPurchase(racing.id, pay(300_000))),
      );

      expect(results.map((r) => r.status).sort()).toEqual([
        200, 200, 200, 422, 422,
      ]);
      const after = await purchaseOf(racing.id);
      expect(after.paye).toBe(900_000);
      expect(after.resteDu).toBe(100_000);
    });

    it('un achat inconnu ou d’une autre boutique : 404', async () => {
      await payPurchase('00000000-0000-4000-8000-0000000fffff', pay(1)).expect(
        404,
      );
      await payPurchase('pas-un-uuid', pay(1)).expect(400);
    });

    it('refuse un montant nul, négatif, décimal, trop grand, un moyen inconnu : 400', async () => {
      const other = await createPurchase(
        FOURNISSEURS[3],
        100_000,
        '2026-12-01',
      );
      for (const bad of [
        {},
        pay(0),
        pay(-5),
        pay(10.5),
        pay(2_000_000_000_000),
        { montant: 100, moyen: 'CHEQUE' },
        { montant: 100 },
        { ...pay(100), extra: true },
      ]) {
        await payPurchase(other.id, bad).expect(400);
      }
      expect((await purchaseOf(other.id)).paye).toBe(0);
    });
  });

  describe('POST /suppliers/:id/payments — réparti sur les achats les plus anciens', () => {
    const supplier = FOURNISSEURS[4];
    let a: Purchase;
    let b: Purchase;
    let c: Purchase;

    beforeAll(async () => {
      // Créés dans le désordre : c'est la date qui compte.
      c = await createPurchase(supplier, 300_000, '2026-12-01');
      a = await createPurchase(supplier, 100_000, '2026-11-01', 30_000);
      b = await createPurchase(supplier, 200_000, '2026-11-15');
    });

    it('la dette de départ : 600 000 − 30 000 = 570 000', async () => {
      expect(await debtOf(supplier)).toBe(570_000);
    });

    it('150 000 : d’abord solder le plus ancien (70 000), puis le suivant (80 000)', async () => {
      const res = await paySupplier(supplier, pay(150_000, 'MTN_MOMO')).expect(
        200,
      );
      const body = (res.body as Envelope<SupplierResult>).data;

      expect(body.repartition).toEqual([
        { purchaseId: a.id, numero: a.numero, montant: 70_000 },
        { purchaseId: b.id, numero: b.numero, montant: 80_000 },
      ]);
      expect(body.fournisseur.dette).toBe(420_000);
    });

    it('les achats reflètent la répartition : le plus ancien soldé, le suivant partiel, le dernier intact', async () => {
      expect(await purchaseOf(a.id)).toMatchObject({
        resteDu: 0,
        statutPaiement: 'PAYE',
      });
      expect(await purchaseOf(b.id)).toMatchObject({
        paye: 80_000,
        resteDu: 120_000,
        statutPaiement: 'PARTIEL',
      });
      expect(await purchaseOf(c.id)).toMatchObject({
        paye: 0,
        resteDu: 300_000,
      });
    });

    it('plus que la dette est refusé avec la dette exacte, rien n’est écrit', async () => {
      const before = await prisma.supplierPayment.count({
        where: { boutiqueId },
      });

      const res = await paySupplier(supplier, pay(420_001)).expect(422);

      expect(code(res)).toBe('PAYMENT_EXCEEDS_DEBT');
      expect((res.body as ErrorBody).error.details).toEqual({
        resteDu: 420_000,
      });
      expect(
        await prisma.supplierPayment.count({ where: { boutiqueId } }),
      ).toBe(before);
    });

    it('payer toute la dette solde tous les achats', async () => {
      const res = await paySupplier(supplier, pay(420_000)).expect(200);

      expect(
        (res.body as Envelope<SupplierResult>).data.fournisseur.dette,
      ).toBe(0);
      for (const purchase of [a, b, c]) {
        expect(await purchaseOf(purchase.id)).toMatchObject({
          resteDu: 0,
          statutPaiement: 'PAYE',
        });
      }
      await paySupplier(supplier, pay(1)).expect(422);
    });

    it('la somme des paiements du fournisseur égale ce qu’il a reçu', async () => {
      const total = await prisma.supplierPayment.aggregate({
        where: { boutiqueId, supplierId: supplier },
        _sum: { montant: true },
      });

      expect(total._sum.montant).toBe(30_000n + 150_000n + 420_000n);
    });

    it('un fournisseur d’une autre boutique, inconnu ou mal écrit', async () => {
      await paySupplier(VOISIN, pay(1)).expect(404);
      await paySupplier('00000000-0000-4000-8000-0000000fffff', pay(1)).expect(
        404,
      );
      await paySupplier('pas-un-uuid', pay(1)).expect(400);
    });

    it('un fournisseur qu’on ne doit rien : tout paiement est refusé', async () => {
      const res = await paySupplier(FOURNISSEURS[5], pay(1)).expect(422);

      expect((res.body as ErrorBody).error.details).toEqual({ resteDu: 0 });
    });

    it('deux paiements simultanés de 400 000 sur 600 000 dus : un seul passe', async () => {
      // Ce fournisseur doit déjà 100 000 (achat d'un test précédent) : 100 000 + 400 000 + 100 000.
      const racing = FOURNISSEURS[3];
      await createPurchase(racing, 400_000, '2026-12-02');
      await createPurchase(racing, 100_000, '2026-12-02');
      const before = await debtOf(racing);
      expect(before).toBe(600_000);

      const results = await Promise.all([
        paySupplier(racing, pay(400_000)),
        paySupplier(racing, pay(400_000)),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
      expect(await debtOf(racing)).toBe(before - 400_000);
    });
  });
});
