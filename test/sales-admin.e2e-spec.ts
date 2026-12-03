/**
 * V-05 : ventes du jour et annulation (RG-10, RG-11) sur une vraie base PostgreSQL.
 * Il touche au stock et à l'argent : le stock remis, la dette annulée et le total du
 * jour doivent être exacts. Jamais sur Neon : la base est vidée au démarrage.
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

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total: number };
}
interface Sale {
  id: string;
  numero: string;
  statut: 'VALIDEE' | 'ANNULEE';
  annulation: { le: string; motif: string; par: string } | null;
  total: number;
  resteDu: number;
}
interface ListItem {
  id: string;
  numero: string;
  statut: string;
  vendeur: string;
  client: string | null;
  articles: number;
  total: number;
}
interface Summary {
  nombre: number;
  total: number;
  encaisse: number;
  credit: number;
  remises: number;
}
interface ErrorBody {
  error: { code?: string };
}

describe('Ventes du jour et annulation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: StockLedger;
  let server: App;
  let admin = '';
  let vendeur = '';
  let vendeur2 = '';
  let boutiqueId = '';
  let adminUserId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const SAVON = '00000000-0000-4000-8000-00000000d001';
  const EAU = '00000000-0000-4000-8000-00000000d002';
  const CLIENT = '00000000-0000-4000-8000-00000000c001';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));
  const sell = (body: object, token = vendeur) =>
    request(server).post('/api/v1/sales').set(auth(token)).send(body);
  const cancel = (id: string, motif = 'Erreur de saisie', token = admin) =>
    request(server)
      .post(`/api/v1/sales/${id}/cancel`)
      .set(auth(token))
      .send({ motif });
  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );
  const cash = (montant: number) => [{ moyen: 'ESPECES', montant }];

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
    ledger = app.get(StockLedger);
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
        {
          boutiqueId,
          nom: 'Fodé',
          identifiant: '622000333',
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    adminUserId = (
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
          nom: 'Eau 1,5 l',
          prixVente: 1_000n,
          coutRevient: 400n,
        },
      ],
    });
    await prisma.customer.create({
      data: { id: CLIENT, boutiqueId, nom: 'Mariam Camara' },
    });
    for (const productId of [SAVON, EAU]) {
      await prisma.$transaction((tx) =>
        ledger.record(tx, {
          boutiqueId,
          productId,
          type: 'RECEPTION',
          quantite: 100,
          userId: adminUserId,
          occurredAt: new Date(),
        }),
      );
    }
    admin = await login('622000111');
    vendeur = await login('622000222');
    vendeur2 = await login('622000333');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('la liste et le résumé du jour (VTE-10, HIS-01, RG-10)', () => {
    let a: Sale;
    let b: Sale;
    let credit: Sale;

    beforeAll(async () => {
      a = data<Sale>(
        await sell({
          lignes: [{ productId: SAVON, quantiteSaisie: 2 }],
          paiements: cash(5_000),
        }).expect(201),
      );
      b = data<Sale>(
        await sell(
          {
            lignes: [{ productId: EAU, quantiteSaisie: 3 }],
            paiements: cash(3_000),
          },
          vendeur2,
        ).expect(201),
      );
      credit = data<Sale>(
        await sell({
          customerId: CLIENT,
          lignes: [{ productId: SAVON, quantiteSaisie: 4 }],
          paiements: cash(4_000),
        }).expect(201),
      );
    });

    it('exige une session', async () => {
      await request(server).get('/api/v1/sales').expect(401);
      await request(server).get('/api/v1/sales/summary').expect(401);
    });

    it('l’admin voit toutes les ventes, la plus récente d’abord', async () => {
      const res = await get('/sales').expect(200);

      expect(data<ListItem[]>(res).map((s) => s.numero)).toEqual([
        credit.numero,
        b.numero,
        a.numero,
      ]);
      expect(data<ListItem[]>(res)[0]).toMatchObject({
        vendeur: 'Aminata',
        client: 'Mariam Camara',
        articles: 1,
        total: 10_000,
      });
      expect((res.body as Envelope<ListItem[]>).meta?.total).toBe(3);
    });

    it('le vendeur ne voit que ses ventes, dans la liste comme dans le résumé', async () => {
      const list = await get('/sales', vendeur2).expect(200);
      expect(data<ListItem[]>(list).map((s) => s.numero)).toEqual([b.numero]);
      const summary = await get('/sales/summary', vendeur2).expect(200);
      expect(data<Summary>(summary)).toMatchObject({ nombre: 1, total: 3_000 });
    });

    it('recherche par numéro, client ou produit ; scan par produit', async () => {
      const byNumber = await get(`/sales?search=${a.numero}`).expect(200);
      expect(data<ListItem[]>(byNumber).map((s) => s.numero)).toEqual([
        a.numero,
      ]);
      const byClient = await get('/sales?search=mariam').expect(200);
      expect(data<ListItem[]>(byClient).map((s) => s.numero)).toEqual([
        credit.numero,
      ]);
      const byProduct = await get('/sales?search=eau').expect(200);
      expect(data<ListItem[]>(byProduct).map((s) => s.numero)).toEqual([
        b.numero,
      ]);
      const scanned = await get(`/sales?productId=${SAVON}`).expect(200);
      expect(data<ListItem[]>(scanned)).toHaveLength(2);
    });

    it('la période : hier ne contient rien, aujourd’hui contient tout', async () => {
      const yesterday = await get(
        '/sales?from=2020-01-01T00:00:00.000Z&to=2020-01-01T23:59:59.999Z',
      ).expect(200);
      expect(data<ListItem[]>(yesterday)).toEqual([]);
      const today = await get(
        `/sales?from=${new Date(Date.now() - 3_600_000).toISOString()}&to=${new Date(Date.now() + 3_600_000).toISOString()}`,
      ).expect(200);
      expect(data<ListItem[]>(today)).toHaveLength(3);
    });

    it('le résumé : nombre, total, encaissé, crédit (RG-10)', async () => {
      const res = await get('/sales/summary').expect(200);

      expect(data<Summary>(res)).toEqual({
        nombre: 3,
        total: 5_000 + 3_000 + 10_000,
        encaisse: 5_000 + 3_000 + 4_000,
        credit: 6_000,
        remises: 0,
      });
    });

    it('refuse une période ou un produit mal formés : 400', async () => {
      await get('/sales?from=hier').expect(400);
      await get('/sales?productId=abc').expect(400);
      await get('/sales?statut=PERDUE').expect(400);
    });
  });

  describe('annuler une vente (VTE-11, RG-11)', () => {
    let sale: Sale;
    let before: number;
    let debtBefore: number;

    beforeAll(async () => {
      before = await stockOf(SAVON);
      const customer = async () =>
        Number(
          (
            await prisma.$queryRaw<{ dette: string }[]>`
              SELECT COALESCE(SUM("reste_du"), 0)::text AS "dette" FROM "sales"
              WHERE "customer_id" = ${CLIENT}::uuid AND "statut" = 'VALIDEE'`
          )[0]?.dette ?? '0',
        );
      debtBefore = await customer();
      sale = data<Sale>(
        await sell({
          customerId: CLIENT,
          lignes: [{ productId: SAVON, quantiteSaisie: 5 }],
          paiements: cash(2_000),
        }).expect(201),
      );
      expect(await stockOf(SAVON)).toBe(before - 5);
      expect(await customer()).toBe(debtBefore + 10_500);
    });

    it('seul l’admin annule : le vendeur reçoit 403 et rien ne bouge', async () => {
      await cancel(sale.id, 'Erreur', vendeur).expect(403);

      expect(await stockOf(SAVON)).toBe(before - 5);
      expect(
        (await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } }))
          .statut,
      ).toBe('VALIDEE');
    });

    it('le motif est obligatoire : 400', async () => {
      await request(server)
        .post(`/api/v1/sales/${sale.id}/cancel`)
        .set(auth(admin))
        .send({})
        .expect(400);
      await cancel(sale.id, 'x').expect(400);
    });

    it('annule : la vente reste visible, marquée annulée avec son motif', async () => {
      const res = await cancel(sale.id, '  Mauvais article ').expect(201);

      expect(data<Sale>(res)).toMatchObject({
        statut: 'ANNULEE',
        annulation: { motif: 'Mauvais article', par: 'Admin' },
      });
      const read = await get(`/sales/${sale.id}`).expect(200);
      expect(data<Sale>(read).statut).toBe('ANNULEE');
    });

    it('le stock est remis par un mouvement ANNULATION_VENTE, au coût d’origine', async () => {
      expect(await stockOf(SAVON)).toBe(before);
      const movements = await prisma.stockMovement.findMany({
        where: { refId: sale.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(movements.map((m) => m.type)).toEqual([
        'VENTE',
        'ANNULATION_VENTE',
      ]);
      expect(Number(movements[1]?.quantite.toString())).toBe(5);
      expect(movements[1]?.coutUnitaire).toBe(1_000n);
    });

    it('la dette du client disparaît avec la vente', async () => {
      const rows = await prisma.$queryRaw<{ dette: string }[]>`
        SELECT COALESCE(SUM("reste_du"), 0)::text AS "dette" FROM "sales"
        WHERE "customer_id" = ${CLIENT}::uuid AND "statut" = 'VALIDEE'`;

      expect(Number(rows[0]?.dette)).toBe(debtBefore);
    });

    it('le total du jour l’exclut (RG-10), mais la liste la montre toujours', async () => {
      const summary = data<Summary>(await get('/sales/summary').expect(200));
      expect(summary.nombre).toBe(3);
      const list = data<ListItem[]>(await get('/sales').expect(200));
      expect(list.find((s) => s.numero === sale.numero)?.statut).toBe(
        'ANNULEE',
      );
      const cancelledOnly = data<ListItem[]>(
        await get('/sales?statut=ANNULEE').expect(200),
      );
      expect(cancelledOnly.map((s) => s.numero)).toEqual([sale.numero]);
    });

    it('annuler deux fois : SALE_ALREADY_CANCELLED (409), le stock n’est remis qu’une fois', async () => {
      const res = await cancel(sale.id).expect(409);

      expect((res.body as ErrorBody).error.code).toBe('SALE_ALREADY_CANCELLED');
      expect(await stockOf(SAVON)).toBe(before);
    });

    it('cinq annulations simultanées : une seule passe, le stock revient exactement', async () => {
      const racing = data<Sale>(
        await sell({
          lignes: [{ productId: EAU, quantiteSaisie: 7 }],
          paiements: cash(7_000),
        }).expect(201),
      );
      const eauBefore = await stockOf(EAU);

      const results = await Promise.all(
        Array.from({ length: 5 }, () => cancel(racing.id)),
      );

      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect(await stockOf(EAU)).toBe(eauBefore + 7);
    });

    it('vente inconnue : 404', async () => {
      await cancel('00000000-0000-4000-8000-0000000fffff').expect(404);
    });
  });

  describe('l’historique : filtres, tri et export (HIS-02, HIS-03)', () => {
    const HISTO = '00000000-0000-4000-8000-00000000c0f1';
    const CATEGORIE = '00000000-0000-4000-8000-00000000ca01';
    let h1: Sale;
    let h2: Sale;
    let h3: Sale;
    let vendeur2Id = '';

    const numeros = async (query: string, token = admin) =>
      data<ListItem[]>(
        await get(`/sales?customerId=${HISTO}${query}`, token).expect(200),
      )
        .map((s) => s.numero)
        .sort();

    beforeAll(async () => {
      await prisma.category.create({
        data: { id: CATEGORIE, boutiqueId, nom: 'Boissons' },
      });
      await prisma.product.update({
        where: { id: EAU },
        data: { categoryId: CATEGORIE },
      });
      await prisma.customer.create({
        data: { id: HISTO, boutiqueId, nom: 'Client Histo' },
      });
      vendeur2Id = (
        await prisma.user.findFirstOrThrow({
          where: { boutiqueId, identifiant: '622000333' },
        })
      ).id;
      const make = async (qte: number, paiements: object[], token = vendeur) =>
        data<Sale>(
          await sell(
            {
              customerId: HISTO,
              lignes: [{ productId: EAU, quantiteSaisie: qte }],
              paiements,
            },
            token,
          ).expect(201),
        );
      h1 = await make(1, cash(1_000));
      h2 = await make(3, [{ moyen: 'ORANGE_MONEY', montant: 1_000 }]);
      h3 = await make(2, cash(2_000), vendeur2);
    });

    it('comptant ou crédit', async () => {
      expect(await numeros('&type=CREDIT')).toEqual([h2.numero]);
      expect(await numeros('&type=COMPTANT')).toEqual(
        [h1.numero, h3.numero].sort(),
      );
    });

    it('moyen de paiement', async () => {
      expect(await numeros('&moyen=ORANGE_MONEY')).toEqual([h2.numero]);
      expect(await numeros('&moyen=MTN_MOMO')).toEqual([]);
    });

    it('montant minimum et maximum', async () => {
      expect(await numeros('&minTotal=1500&maxTotal=2500')).toEqual([
        h3.numero,
      ]);
    });

    it('tri par total', async () => {
      const asc = data<ListItem[]>(
        await get(
          `/sales?customerId=${HISTO}&sortBy=total&sortOrder=asc`,
        ).expect(200),
      );
      expect(asc.map((s) => s.total)).toEqual([1_000, 2_000, 3_000]);
      const desc = data<ListItem[]>(
        await get(
          `/sales?customerId=${HISTO}&sortBy=total&sortOrder=desc`,
        ).expect(200),
      );
      expect(desc.map((s) => s.total)).toEqual([3_000, 2_000, 1_000]);
    });

    it('vendeur : l’admin cible un vendeur, un vendeur reste limité à lui-même', async () => {
      expect(await numeros(`&vendeurId=${vendeur2Id}`)).toEqual([h3.numero]);
      expect(await numeros(`&vendeurId=${vendeur2Id}`, vendeur)).toEqual(
        [h1.numero, h2.numero].sort(),
      );
    });

    it('catégorie du produit vendu', async () => {
      expect(await numeros(`&categoryId=${CATEGORIE}`)).toHaveLength(3);
      expect(
        await numeros('&categoryId=00000000-0000-4000-8000-00000000ca99'),
      ).toEqual([]);
    });

    it('le résumé suit les mêmes filtres', async () => {
      const res = await get(
        `/sales/summary?customerId=${HISTO}&type=CREDIT`,
      ).expect(200);
      expect(data<Summary>(res)).toEqual({
        nombre: 1,
        total: 3_000,
        encaisse: 1_000,
        credit: 2_000,
        remises: 0,
      });
    });

    it('export PDF : un vrai PDF téléchargeable', async () => {
      const res = await get(`/sales/export?format=pdf&customerId=${HISTO}`)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toMatch(
        /attachment; filename="ventes-\d{4}-\d{2}-\d{2}\.pdf"/,
      );
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('export Excel : un vrai classeur .xlsx', async () => {
      const res = await get('/sales/export?format=xlsx')
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    });

    it('export réservé à l’admin ; format obligatoire et connu', async () => {
      await get('/sales/export?format=pdf', vendeur).expect(403);
      await get('/sales/export').expect(400);
      await get('/sales/export?format=doc').expect(400);
    });

    it('refuse un tri, un type ou un montant mal formés : 400', async () => {
      await get('/sales?sortBy=prix').expect(400);
      await get('/sales?type=MIXTE').expect(400);
      await get('/sales?minTotal=abc').expect(400);
    });
  });
});
