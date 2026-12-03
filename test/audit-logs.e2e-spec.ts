/**
 * D-04 : le journal d'audit sur une vraie base PostgreSQL. Chaque opération sensible laisse sa trace
 * dans la même transaction ; une opération refusée n'en laisse aucune. Jamais sur Neon : base vidée
 * au démarrage.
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
interface Entry {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string;
  auteur: string | null;
  appareil: string | null;
  avant: Record<string, unknown> | null;
  apres: Record<string, unknown> | null;
}

describe("Journal d'audit (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const SAVON = '00000000-0000-4000-8000-00000000d001';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, body: object, token = admin) =>
    request(server).post(`/api/v1${path}`).set(auth(token)).send(body);
  const logs = async (query = ''): Promise<Entry[]> =>
    data<Entry[]>(await get(`/audit-logs?limit=100${query}`).expect(200));
  const count = (action: string) =>
    prisma.auditLog.count({ where: { boutiqueId, action } });

  async function login(
    identifiant: string,
    deviceId?: string,
  ): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({
        identifiant,
        motDePasse: MOT_DE_PASSE,
        ...(deviceId ? { deviceId } : {}),
      })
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
    const adminUser = await prisma.user.findFirstOrThrow({
      where: { boutiqueId, identifiant: '622000111' },
    });
    const device = await prisma.device.create({
      data: { boutiqueId, code: 'A1', nom: 'Caisse' },
    });
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.create({
      data: {
        id: SAVON,
        boutiqueId,
        unitId: UNITE,
        nom: 'Savon',
        prixVente: 2_500n,
        coutRevient: 1_000n,
      },
    });
    await prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId,
        productId: SAVON,
        type: 'RECEPTION',
        quantite: 50,
        userId: adminUser.id,
        occurredAt: new Date(),
      }),
    );
    admin = await login('622000111');
    vendeur = await login('622000222', device.id);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('lecture réservée à l’admin : session exigée, le vendeur reçoit 403', async () => {
    await request(server).get('/api/v1/audit-logs').expect(401);
    await get('/audit-logs', vendeur).expect(403);
  });

  describe('les ventes', () => {
    let saleId = '';

    it('une vente laisse sa trace : auteur, appareil, numéro, total', async () => {
      const res = await post(
        '/sales',
        {
          lignes: [{ productId: SAVON, quantiteSaisie: 3 }],
          paiements: [{ moyen: 'ESPECES', montant: 7_500 }],
        },
        vendeur,
      ).expect(201);
      saleId = data<{ id: string }>(res).id;

      const [entry] = await logs(`&action=sale.create&entityId=${saleId}`);

      expect(entry).toMatchObject({
        action: 'sale.create',
        entityType: 'sale',
        entityId: saleId,
        auteur: 'Aminata',
        appareil: 'A1',
        avant: null,
        apres: { total: 7_500, montantRegle: 7_500, resteDu: 0, lignes: 1 },
      });
      expect(entry?.apres?.['numero']).toMatch(/^A1-\d{6}$/);
    });

    it('rejouer la même vente ne laisse pas de seconde trace', async () => {
      const id = '00000000-0000-4000-8000-0000000aa001';
      const body = {
        id,
        lignes: [{ productId: SAVON, quantiteSaisie: 1 }],
        paiements: [{ moyen: 'ESPECES', montant: 2_500 }],
      };

      await post('/sales', body, vendeur).expect(201);
      await post('/sales', body, vendeur).expect(201);

      expect(
        await prisma.auditLog.count({
          where: { boutiqueId, action: 'sale.create', entityId: id },
        }),
      ).toBe(1);
    });

    it('une vente refusée ne laisse aucune trace (même transaction)', async () => {
      const before = await count('sale.create');

      await post(
        '/sales',
        {
          lignes: [{ productId: SAVON, quantiteSaisie: 1 }],
          paiements: [{ moyen: 'ESPECES', montant: 9_999 }],
        },
        vendeur,
      ).expect(422);

      expect(await count('sale.create')).toBe(before);
    });

    it('l’annulation laisse sa trace avec le motif, et le mouvement de stock inverse aussi', async () => {
      await post(`/sales/${saleId}/cancel`, {
        motif: 'Erreur de saisie',
      }).expect(201);

      const cancel = await logs(`&action=sale.cancel&entityId=${saleId}`);
      expect(cancel).toHaveLength(1);
      expect(cancel[0]).toMatchObject({
        auteur: 'Admin',
        avant: { statut: 'VALIDEE' },
        apres: { statut: 'ANNULEE', motif: 'Erreur de saisie' },
      });
      const stock = await logs('&action=stock.annulation_vente');
      expect(stock.some((e) => (e.apres?.['quantite'] as number) === 3)).toBe(
        true,
      );
    });

    it('annuler deux fois (409) ne laisse pas de seconde trace', async () => {
      await post(`/sales/${saleId}/cancel`, { motif: 'Encore' }).expect(409);

      expect(
        await prisma.auditLog.count({
          where: { boutiqueId, action: 'sale.cancel', entityId: saleId },
        }),
      ).toBe(1);
    });
  });

  describe('le stock', () => {
    it('une sortie, une correction et leur annulation sont tracées avec le stock avant et après', async () => {
      const exit = data<{ id: string }>(
        await post('/stock/exits', {
          productId: SAVON,
          quantite: 2,
          motif: 'PRODUIT_ENDOMMAGE',
        }).expect(201),
      );
      await post('/stock/corrections', {
        productId: SAVON,
        quantiteComptee: 40,
        motif: 'COMPTAGE',
      }).expect(201);
      await post(`/stock/movements/${exit.id}/reverse`, {
        motif: 'Erreur de saisie',
      }).expect(200);

      const sortie = (await logs('&action=stock.sortie'))[0];
      expect(sortie).toMatchObject({
        entityType: 'stock_movement',
        entityId: exit.id,
        auteur: 'Admin',
        avant: { productId: SAVON },
        apres: { quantite: -2, motif: 'PRODUIT_ENDOMMAGE' },
      });
      const correction = (await logs('&action=stock.correction'))[0];
      expect(correction?.apres).toMatchObject({ stock: 40, motif: 'COMPTAGE' });
      expect(await count('stock.annulation_mouvement')).toBe(1);
    });

    it('les ventes ne gonflent pas le journal de mouvements « stock » : une trace par vente seulement', async () => {
      expect(await count('stock.vente')).toBe(0);
    });
  });

  describe('produits, comptes et argent', () => {
    it('un changement de prix est tracé avec l’avant et l’après ; un changement de nom ne l’est pas', async () => {
      await request(server)
        .patch(`/api/v1/products/${SAVON}`)
        .set(auth(admin))
        .send({ nom: 'Savon Lux' })
        .expect(200);
      expect(await count('product.price')).toBe(0);

      await request(server)
        .patch(`/api/v1/products/${SAVON}`)
        .set(auth(admin))
        .send({ prixVente: 3_000 })
        .expect(200);

      const [entry] = await logs('&action=product.price');
      expect(entry).toMatchObject({
        entityId: SAVON,
        auteur: 'Admin',
        avant: { prixVente: 2_500 },
        apres: { prixVente: 3_000 },
      });
    });

    it('un nouveau produit est tracé', async () => {
      const created = data<{ id: string }>(
        await post('/products', {
          nom: 'Eau',
          unitId: UNITE,
          prixVente: 1_000,
        }).expect(201),
      );

      const [entry] = await logs(
        `&action=product.create&entityId=${created.id}`,
      );
      expect(entry?.apres).toMatchObject({ nom: 'Eau', prixVente: 1_000 });
    });

    it('la création d’un compte est tracée (sans mot de passe) ; un doublon d’identifiant ne laisse rien', async () => {
      const created = data<{ id: string }>(
        await post('/users', {
          nom: 'Fodé',
          identifiant: '622000444',
          motDePasseProvisoire: 'provisoire1',
          role: 'VENDEUR',
        }).expect(201),
      );
      await post('/users', {
        nom: 'Fodé bis',
        identifiant: '622000444',
        motDePasseProvisoire: 'provisoire1',
        role: 'VENDEUR',
      }).expect(409);

      const entries = await logs('&action=user.create');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        entityId: created.id,
        auteur: 'Admin',
        apres: { nom: 'Fodé', identifiant: '622000444', role: 'VENDEUR' },
      });
      expect(JSON.stringify(entries[0])).not.toContain('provisoire1');
      expect(JSON.stringify(entries[0])).not.toContain('passwordHash');
    });

    it('l’annulation d’une dépense et le remboursement d’une dette sont tracés', async () => {
      const category = data<{ id: string }>(
        await post('/expense-categories', { nom: 'Loyer' }).expect(201),
      );
      const expense = data<{ id: string }>(
        await post('/expenses', {
          categoryId: category.id,
          montant: 50_000,
          moyen: 'ESPECES',
          date: '2026-12-02',
        }).expect(201),
      );
      await post(`/expenses/${expense.id}/cancel`, { motif: 'Doublon' }).expect(
        201,
      );
      const customer = data<{ id: string }>(
        await post('/customers', { nom: 'Mariam Camara' }).expect(201),
      );
      await post(
        '/sales',
        {
          customerId: customer.id,
          lignes: [{ productId: SAVON, quantiteSaisie: 2 }],
          paiements: [],
        },
        vendeur,
      ).expect(201);
      await post(`/customers/${customer.id}/payments`, {
        montant: 2_000,
        moyen: 'ORANGE_MONEY',
      }).expect(201);

      expect((await logs('&action=expense.cancel'))[0]).toMatchObject({
        entityId: expense.id,
        apres: { motif: 'Doublon' },
      });
      expect((await logs('&action=customer.payment'))[0]).toMatchObject({
        entityId: customer.id,
        apres: { montant: 2_000, moyen: 'ORANGE_MONEY' },
      });
    });
  });

  describe('lecture', () => {
    it('le plus récent d’abord, avec le total ; filtres par action, objet, auteur et période', async () => {
      const res = await get('/audit-logs?limit=100').expect(200);
      const all = data<Entry[]>(res);

      expect((res.body as Envelope<Entry[]>).meta?.total).toBe(all.length);
      const times = all.map((e) => e.createdAt);
      expect([...times].sort().reverse()).toEqual(times);
      const adminId = (
        await prisma.user.findFirstOrThrow({
          where: { boutiqueId, identifiant: '622000111' },
        })
      ).id;
      const mine = await logs(`&userId=${adminId}`);
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((e) => e.auteur === 'Admin')).toBe(true);
      const today = new Date().toISOString().slice(0, 10);
      expect((await logs(`&from=${today}&to=${today}`)).length).toBe(
        all.length,
      );
      expect(await logs('&from=2020-01-01&to=2020-01-31')).toEqual([]);
      expect(
        (await logs('&entityType=sale')).every((e) => e.entityType === 'sale'),
      ).toBe(true);
    });

    it('pagination : 5 par page, rien de répété', async () => {
      const first = data<Entry[]>(
        await get('/audit-logs?limit=5&page=1').expect(200),
      );
      const second = data<Entry[]>(
        await get('/audit-logs?limit=5&page=2').expect(200),
      );

      expect(first).toHaveLength(5);
      expect(new Set([...first, ...second].map((e) => e.id)).size).toBe(
        first.length + second.length,
      );
    });

    it('refuse une date ou un identifiant mal formés, et une période à l’envers : 400', async () => {
      await get('/audit-logs?from=hier').expect(400);
      await get('/audit-logs?entityId=abc').expect(400);
      await get('/audit-logs?from=2026-12-10&to=2026-12-01').expect(400);
    });

    it('le journal ne se modifie pas depuis l’API', async () => {
      await request(server)
        .delete('/api/v1/audit-logs')
        .set(auth(admin))
        .expect(404);
      await request(server)
        .post('/api/v1/audit-logs')
        .set(auth(admin))
        .send({})
        .expect(404);
    });

    it('les traces d’une boutique ne sont jamais lisibles par une autre', async () => {
      const other = await prisma.boutique.create({ data: { nom: 'Autre' } });
      await prisma.auditLog.create({
        data: {
          boutiqueId: other.id,
          action: 'sale.create',
          entityType: 'sale',
          entityId: '00000000-0000-4000-8000-0000000bb001',
        },
      });

      const all = await logs('&entityId=00000000-0000-4000-8000-0000000bb001');

      expect(all).toEqual([]);
    });
  });
});
