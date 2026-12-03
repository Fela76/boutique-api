/**
 * D-02 : tableau de bord et rapports sur une vraie base PostgreSQL. Ce sont des chiffres d'argent :
 * chaque total est recalculé à la main dans ce test (RG-09, RG-10, coût de revient du moment).
 * Jamais sur Neon : la base est vidée au démarrage.
 */
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { readSheet } from 'read-excel-file/node';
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
interface ErrorBody {
  error: { code?: string };
}

describe('Tableau de bord et rapports (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const [P1, P2, P3] = [1, 2, 3].map(
    (n) => `00000000-0000-4000-8000-00000000d00${n}`,
  ) as [string, string, string];
  const CLIENT = '00000000-0000-4000-8000-00000000c001';
  const today = new Date().toISOString().slice(0, 10);

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, body: object, token = admin) =>
    request(server).post(`/api/v1${path}`).set(auth(token)).send(body);
  const cash = (montant: number) => ({ moyen: 'ESPECES', montant });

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
    const boutiqueId = boutique.id;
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
    const adminId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: '622000111' },
      })
    ).id;
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.createMany({
      data: [
        {
          id: P1,
          boutiqueId,
          unitId: UNITE,
          nom: 'Savon',
          prixVente: 2_500n,
          coutRevient: 1_000n,
        },
        {
          id: P2,
          boutiqueId,
          unitId: UNITE,
          nom: 'Eau',
          prixVente: 1_000n,
          coutRevient: 400n,
        },
        {
          id: P3,
          boutiqueId,
          unitId: UNITE,
          nom: 'Huile (ne se vend pas)',
          prixVente: 5_000n,
          coutRevient: 2_000n,
        },
      ],
    });
    await prisma.customer.create({
      data: { id: CLIENT, boutiqueId, nom: 'Mariam Camara' },
    });
    for (const [productId, quantite] of [
      [P1, 50],
      [P2, 50],
      [P3, 20],
    ] as const) {
      await prisma.$transaction((tx) =>
        ledger.record(tx, {
          boutiqueId,
          productId,
          type: 'RECEPTION',
          quantite,
          userId: adminId,
          occurredAt: new Date(),
        }),
      );
    }
    admin = await login('622000111');
    vendeur = await login('622000222');

    // Quatre ventes validées + une annulée.
    await post(
      '/sales',
      {
        lignes: [{ productId: P1, quantiteSaisie: 2 }],
        paiements: [cash(5_000)],
      },
      vendeur,
    ).expect(201);
    await post(
      '/sales',
      {
        lignes: [{ productId: P2, quantiteSaisie: 5 }],
        paiements: [cash(2_000), { moyen: 'ORANGE_MONEY', montant: 3_000 }],
      },
      vendeur,
    ).expect(201);
    await post(
      '/sales',
      {
        customerId: CLIENT,
        lignes: [{ productId: P1, quantiteSaisie: 1 }],
        paiements: [cash(500)],
      },
      vendeur,
    ).expect(201);
    await post(
      '/sales',
      {
        lignes: [{ productId: P1, quantiteSaisie: 4 }],
        remise: 500,
        paiements: [cash(9_500)],
      },
      admin,
    ).expect(201);
    const cancelled = data<{ id: string }>(
      await post(
        '/sales',
        {
          lignes: [{ productId: P2, quantiteSaisie: 1 }],
          paiements: [cash(1_000)],
        },
        vendeur,
      ).expect(201),
    );
    await post(`/sales/${cancelled.id}/cancel`, { motif: 'Erreur' }).expect(
      201,
    );

    // Un remboursement de dette de 1 000.
    await post(`/customers/${CLIENT}/payments`, {
      montant: 1_000,
      moyen: 'ESPECES',
    }).expect(201);

    // Pertes : une sortie endommagée (comptée), une sortie annulée (non comptée), un comptage négatif.
    await post('/stock/exits', {
      productId: P1,
      quantite: 2,
      motif: 'PRODUIT_ENDOMMAGE',
    }).expect(201);
    const reversed = data<{ id: string }>(
      await post('/stock/exits', {
        productId: P2,
        quantite: 1,
        motif: 'DATE_DEPASSEE',
      }).expect(201),
    );
    await post(`/stock/movements/${reversed.id}/reverse`, {
      motif: 'Erreur de saisie',
    }).expect(200);
    await post('/stock/corrections', {
      productId: P2,
      quantiteComptee: 42,
      motif: 'COMPTAGE',
    }).expect(201);

    // Dépenses : une active de 20 000, une annulée de 99 000.
    const category = data<{ id: string }>(
      await post('/expense-categories', { nom: 'Loyer' }).expect(201),
    );
    await post('/expenses', {
      categoryId: category.id,
      montant: 20_000,
      moyen: 'ESPECES',
      date: today,
    }).expect(201);
    const wrong = data<{ id: string }>(
      await post('/expenses', {
        categoryId: category.id,
        montant: 99_000,
        moyen: 'ESPECES',
        date: today,
      }).expect(201),
    );
    await post(`/expenses/${wrong.id}/cancel`, { motif: 'Erreur' }).expect(201);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  it('tout est réservé à l’admin : session exigée, le vendeur reçoit 403', async () => {
    await request(server).get('/api/v1/reports/dashboard').expect(401);
    for (const path of [
      'dashboard',
      'sales',
      'top-products',
      'stock',
      'expenses',
      'debts',
    ]) {
      await get(`/reports/${path}`, vendeur).expect(403);
    }
  });

  describe('accueil (RAP-01)', () => {
    it('ventes du jour hors annulées, encaissé avec remboursement, bénéfice estimé, dépenses', async () => {
      const res = data<Record<string, unknown>>(
        await get('/reports/dashboard').expect(200),
      );

      expect(res).toMatchObject({
        date: today,
        ventes: { nombre: 4, total: 22_000, credit: 2_000 },
        // 5 000 + 5 000 + 500 + 9 500 payés, + 1 000 de dette remboursée (RG-09).
        encaisse: 21_000,
        remboursements: 1_000,
        // Lignes : (5 000−2 000) + (5 000−2 000) + (2 500−1 000) + (10 000−4 000) = 13 500 ; moins 500 de remise.
        beneficeEstime: 13_000,
        depenses: 20_000,
        aSurveiller: {
          stockFaible: 0,
          epuises: 0,
          bientotPerimes: 0,
          ventesAVerifier: 0,
        },
      });
      expect(res['dernieresVentes']).toHaveLength(5);
      expect(
        (res['dernieresVentes'] as { statut: string }[]).some(
          (s) => s.statut === 'ANNULEE',
        ),
      ).toBe(true);
    });

    it('à surveiller : un produit épuisé et des ventes à vérifier apparaissent', async () => {
      await post(
        '/sales',
        {
          lignes: [{ productId: P3, quantiteSaisie: 25 }],
          paiements: [cash(125_000)],
        },
        vendeur,
      ).expect(201);

      const res = data<{ aSurveiller: Record<string, number> }>(
        await get('/reports/dashboard').expect(200),
      );

      // 20 en stock, 25 vendus : stock négatif (RG-12) → épuisé/négatif et vente à vérifier.
      expect(res.aSurveiller).toMatchObject({ epuises: 1, ventesAVerifier: 1 });
    });
  });

  describe('ventes (RAP-02)', () => {
    it('une période sans dates = ce mois ; une période à l’envers ou mal écrite : 400', async () => {
      const month = data<{ from: string; to: string }>(
        await get('/reports/sales').expect(200),
      );
      expect(month.from).toBe(`${today.slice(0, 8)}01`);
      expect(month.to).toBe(today);
      await get('/reports/sales?from=2026-12-10&to=2026-12-01').expect(400);
      const bad = await get('/reports/sales?from=hier').expect(400);
      expect((bad.body as ErrorBody).error).toBeDefined();
    });

    it('une période sans vente : tout à zéro', async () => {
      const res = data<Record<string, unknown>>(
        await get('/reports/sales?from=2020-01-01&to=2020-01-31').expect(200),
      );

      expect(res).toMatchObject({
        nombre: 0,
        total: 0,
        encaisse: 0,
        credit: 0,
        remises: 0,
        marge: 0,
      });
      expect(res['parMoyen']).toEqual([]);
      expect(res['parJour']).toEqual([]);
    });

    it('chiffres, moyens de paiement, vendeurs et jours de la période (sans la vente annulée ni celle à 125 000)', async () => {
      await get(`/reports/sales?from=${today}&to=${today}`).expect(200);
      // La vente de 125 000 de l'accueil est dans la période : on la prend en compte.
      const res = data<Record<string, unknown>>(
        await get(`/reports/sales?from=${today}&to=${today}`).expect(200),
      );

      expect(res).toMatchObject({
        nombre: 5,
        total: 147_000,
        credit: 2_000,
        remises: 500,
        encaisse: 146_000,
      });
      const byMethod = res['parMoyen'] as { moyen: string; montant: number }[];
      expect(byMethod).toEqual([
        { moyen: 'ESPECES', montant: 142_000 },
        { moyen: 'ORANGE_MONEY', montant: 3_000 },
      ]);
      const sellers = res['parVendeur'] as {
        vendeur: string;
        nombre: number;
        total: number;
      }[];
      expect(sellers).toEqual([
        {
          vendeurId: expect.any(String) as string,
          vendeur: 'Aminata',
          nombre: 4,
          total: 137_500,
        },
        {
          vendeurId: expect.any(String) as string,
          vendeur: 'Admin',
          nombre: 1,
          total: 9_500,
        },
      ]);
      expect(res['parJour']).toEqual([
        { date: today, nombre: 5, total: 147_000 },
      ]);
    });
  });

  describe('meilleures ventes (RAP-03)', () => {
    it('par montant puis par quantité, sans la vente annulée', async () => {
      const byAmount = data<{
        par: string;
        produits: { nom: string; quantite: number; montant: number }[];
      }>(
        await get(`/reports/top-products?from=${today}&to=${today}`).expect(
          200,
        ),
      );
      expect(byAmount.par).toBe('montant');
      expect(
        byAmount.produits.map((p) => [p.nom, p.quantite, p.montant]),
      ).toEqual([
        ['Huile (ne se vend pas)', 25, 125_000],
        ['Savon', 7, 17_500],
        ['Eau', 5, 5_000],
      ]);
      const byQuantity = data<{ produits: { nom: string }[] }>(
        await get(
          `/reports/top-products?from=${today}&to=${today}&par=quantite&limit=2`,
        ).expect(200),
      );
      expect(byQuantity.produits.map((p) => p.nom)).toEqual([
        'Huile (ne se vend pas)',
        'Savon',
      ]);
    });

    it('refuse un classement ou une limite inconnus : 400', async () => {
      await get('/reports/top-products?par=prix').expect(400);
      await get('/reports/top-products?limit=500').expect(400);
    });
  });

  describe('stock (valeur, pertes, produits qui dorment)', () => {
    it('valeur au coût de revient, pertes par motif sans le mouvement annulé', async () => {
      const res = data<{
        valeur: number;
        produits: number;
        pertes: {
          motif: string;
          mouvements: number;
          quantite: number;
          valeur: number;
        }[];
        totalPertes: number;
      }>(await get(`/reports/stock?from=${today}&to=${today}`).expect(200));

      // Savon : 50−2−1−4−2 = 41 × 1 000 ; Eau : 42 × 400 ; Huile : 20−25 = −5 (négatif, ne compte pas).
      expect(res.valeur).toBe(41_000 + 16_800);
      expect(res.produits).toBe(3);
      expect(res.pertes).toEqual([
        {
          motif: 'PRODUIT_ENDOMMAGE',
          mouvements: 1,
          quantite: 2,
          valeur: 2_000,
        },
        { motif: 'COMPTAGE', mouvements: 1, quantite: 3, valeur: 1_200 },
      ]);
      expect(res.totalPertes).toBe(3_200);
    });

    it('les produits qui dorment : du stock et aucune vente depuis 30 jours', async () => {
      const first = data<{ dorment: { nom: string }[] }>(
        await get('/reports/stock').expect(200),
      );
      // Tous les produits ont été vendus aujourd'hui : rien ne dort.
      expect(first.dorment).toEqual([]);

      const quick = data<{ jours: number }>(
        await get('/reports/stock?jours=1').expect(200),
      );
      expect(quick.jours).toBe(1);
    });

    it('un produit en stock jamais vendu dort', async () => {
      const boutique = await prisma.boutique.findFirstOrThrow({});
      const sleeper = '00000000-0000-4000-8000-00000000d0ff';
      await prisma.product.create({
        data: {
          id: sleeper,
          boutiqueId: boutique.id,
          unitId: UNITE,
          nom: 'Stock oublié',
          prixVente: 1_000n,
          coutRevient: 3_000n,
        },
      });
      await prisma.productStock.create({
        data: { productId: sleeper, boutiqueId: boutique.id, quantite: 10 },
      });

      const res = data<{
        dorment: {
          nom: string;
          stock: number;
          valeur: number;
          derniereVente: string | null;
        }[];
      }>(await get('/reports/stock').expect(200));

      expect(res.dorment).toEqual([
        {
          productId: sleeper,
          nom: 'Stock oublié',
          stock: 10,
          valeur: 30_000,
          derniereVente: null,
        },
      ]);
    });
  });

  describe('dépenses et dettes (RAP-04)', () => {
    it('dépenses : total des actives, par catégorie', async () => {
      const res = data<{
        total: number;
        parCategorie: { categorie: string; total: number }[];
      }>(await get(`/reports/expenses?from=${today}&to=${today}`).expect(200));

      expect(res.total).toBe(20_000);
      expect(res.parCategorie).toEqual([
        expect.objectContaining({ categorie: 'Loyer', total: 20_000 }),
      ]);
    });

    it('dettes : total dû et plus gros débiteurs (restes dus moins remboursements)', async () => {
      const res = data<{
        totalDette: number;
        avecDette: number;
        clients: { nom: string; dette: number }[];
      }>(await get('/reports/debts').expect(200));

      expect(res.totalDette).toBe(1_000);
      expect(res.avecDette).toBe(1);
      expect(res.clients).toEqual([
        expect.objectContaining({ nom: 'Mariam Camara', dette: 1_000 }),
      ]);
    });
  });

  describe('exports PDF et Excel (D-03, RAP-05)', () => {
    const download = (path: string, token = admin) =>
      request(server)
        .get(`/api/v1${path}`)
        .set(auth(token))
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        });

    it('chaque rapport sort en PDF : un vrai fichier à télécharger', async () => {
      for (const path of [
        'sales',
        'top-products',
        'stock',
        'expenses',
        'debts',
      ]) {
        const res = await download(
          path === 'debts'
            ? '/reports/debts?format=pdf'
            : `/reports/${path}?format=pdf&from=${today}&to=${today}`,
        ).expect(200);

        expect(res.headers['content-type']).toContain('application/pdf');
        expect(res.headers['content-disposition']).toMatch(
          /attachment; filename="rapport-[a-z-]+-.+.pdf"/,
        );
        expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      }
    });

    it('le rapport des ventes en Excel : les mêmes chiffres que l’écran, en nombres', async () => {
      const res = await download(
        `/reports/sales?format=xlsx&from=${today}&to=${today}`,
      ).expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      const sheet = await readSheet(res.body as Buffer);
      const lines = sheet.map((row) => row.filter((c) => c !== null).join('|'));
      expect(lines[0]).toBe('Test');
      expect(lines[1]).toBe('Rapport des ventes');
      expect(lines).toContain('Total des ventes|147000');
      expect(lines).toContain('Vendu à crédit|2000');
      expect(lines).toContain('Espèces|142000');
      expect(lines).toContain('Orange Money|3000');
      expect(lines).toContain(`Aminata|4|137500`);
    });

    it('stock, dépenses et dettes en Excel : pertes sans le mouvement annulé, dépenses actives, dettes', async () => {
      const stockFile = await download(
        `/reports/stock?format=xlsx&from=${today}&to=${today}`,
      ).expect(200);
      const stock = (await readSheet(stockFile.body as Buffer)).map((r) =>
        r.filter((c) => c !== null).join('|'),
      );
      expect(stock).toContain('Produit endommagé|1|2|2000');
      expect(stock).toContain('Comptage|1|3|1200');
      expect(stock).toContain('Total|3200');

      const expensesFile = await download(
        `/reports/expenses?format=xlsx&from=${today}&to=${today}`,
      ).expect(200);
      const expenses = (await readSheet(expensesFile.body as Buffer)).map((r) =>
        r.filter((c) => c !== null).join('|'),
      );
      expect(expenses).toContain('Loyer|1|20000');

      const debtsFile = await download('/reports/debts?format=xlsx').expect(
        200,
      );
      const debts = (await readSheet(debtsFile.body as Buffer)).map((r) =>
        r.filter((c) => c !== null).join('|'),
      );
      expect(debts).toContain('Mariam Camara|1000');
    });

    it('réservé à l’admin ; format inconnu : 400 ; période à l’envers : 400 ; sans format : toujours du JSON', async () => {
      await download('/reports/sales?format=pdf', vendeur).expect(403);
      await get('/reports/sales?format=doc').expect(400);
      await get('/reports/debts?format=doc').expect(400);
      await get(
        '/reports/sales?format=pdf&from=2026-12-10&to=2026-12-01',
      ).expect(400);
      const json = await get('/reports/sales').expect(200);
      expect(json.headers['content-type']).toContain('application/json');
    });
  });
});
