/**
 * Tarifs détail et gros de bout en bout, sur une vraie base PostgreSQL : prix gros saisis sur
 * la fiche et sur les conditionnements, tarif de la ligne de vente, minimum du bon tarif selon le
 * rôle, stock identique quel que soit le tarif, appareil vendeur sans coût de revient.
 * Jamais sur Neon : la base est vidée au démarrage.
 */
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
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
  error: { code?: string; details?: Record<string, unknown> };
}
interface ProductBody {
  id: string;
  prixVente: number | null;
  prixMin: number | null;
  prixMinGros: number | null;
  prixAchat?: number;
  coutRevient?: number;
}
interface SaleBody {
  id: string;
  total: number;
  lignes: {
    tarif: string | null;
    prixUnitaire: number;
    prixIndicatif: number | null;
  }[];
}

describe('Tarifs détail et gros (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const HUILE = '00000000-0000-4000-8000-00000000d101';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;
  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );
  const sell = (lignes: object[], total: number, token = vendeur) =>
    request(server)
      .post('/api/v1/sales')
      .set(auth(token))
      .send({ lignes, paiements: [{ moyen: 'ESPECES', montant: total }] });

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
    adminUserId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: '622000111' },
      })
    ).id;
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    admin = await login('622000111');
    vendeur = await login('622000222');
    // Huile : détail 20 000 (min 18 000), gros 17 000 (min 15 500), coût 12 000.
    await prisma.product.create({
      data: {
        id: HUILE,
        boutiqueId,
        unitId,
        nom: 'Huile 1 L',
        prixVente: 20_000n,
        prixMin: 18_000n,
        prixMinGros: 15_500n,
        prixAchat: 12_000n,
        coutRevient: 12_000n,
      },
    });
    await prisma.productPackaging.create({
      data: {
        id: '00000000-0000-4000-8000-00000000e101',
        boutiqueId,
        productId: HUILE,
        nom: 'Carton de 12',
        quantiteBase: 12,
        prixVente: 230_000n,
        prixMin: 210_000n,
        prixMinGros: 180_000n,
      },
    });
    await prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId,
        productId: HUILE,
        type: 'RECEPTION',
        quantite: 200,
        userId: adminUserId,
        occurredAt: new Date(),
      }),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  describe('la fiche produit', () => {
    it('crée un produit avec ses prix gros, et les relit', async () => {
      const res = await request(server)
        .post('/api/v1/products')
        .set(auth(admin))
        .send({
          nom: 'Sucre 1 kg',
          unitId,
          prixMin: 1_800,
          prixMinGros: 1_700,
          prixAchat: 1_500,
        })
        .expect(201);
      const created = data<ProductBody>(res);
      expect(created).toMatchObject({
        prixMin: 1_800,
        prixMinGros: 1_700,
      });
      const read = await request(server)
        .get(`/api/v1/products/${created.id}`)
        .set(auth(admin))
        .expect(200);
      expect(data<ProductBody>(read)).toMatchObject({
        prixMinGros: 1_700,
      });
    });

    it('modifie le gros, l’enlève avec null, et trace le changement', async () => {
      const id = data<ProductBody>(
        await request(server)
          .post('/api/v1/products')
          .set(auth(admin))
          .send({ nom: 'Lait', unitId, prixMin: 900 })
          .expect(201),
      ).id;
      const patched = await request(server)
        .patch(`/api/v1/products/${id}`)
        .set(auth(admin))
        .send({ prixMinGros: 700 })
        .expect(200);
      expect(data<ProductBody>(patched)).toMatchObject({
        prixMinGros: 700,
      });
      const cleared = await request(server)
        .patch(`/api/v1/products/${id}`)
        .set(auth(admin))
        .send({ prixMinGros: null })
        .expect(200);
      expect(data<ProductBody>(cleared)).toMatchObject({
        prixMinGros: null,
      });
      const audits = await prisma.auditLog.findMany({
        where: { entityId: id, action: 'product.price' },
      });
      expect(audits.length).toBeGreaterThanOrEqual(2);
    });

    it('un prix gros négatif ou décimal est refusé', async () => {
      await request(server)
        .post('/api/v1/products')
        .set(auth(admin))
        .send({ nom: 'Faux', unitId, prixMinGros: -5 })
        .expect(400);
      await request(server)
        .post('/api/v1/products')
        .set(auth(admin))
        .send({ nom: 'Faux', unitId, prixMinGros: 12.5 })
        .expect(400);
    });

    it('les conditionnements gardent leurs prix gros', async () => {
      const res = await request(server)
        .put(`/api/v1/products/${HUILE}/packagings`)
        .set(auth(admin))
        .send({
          conditionnements: [
            {
              id: '00000000-0000-4000-8000-00000000e101',
              nom: 'Carton de 12',
              quantiteBase: 12,
              prixMin: 210_000,
              prixMinGros: 180_000,
            },
          ],
        })
        .expect(200);
      expect(data<{ prixMinGros: number | null }[]>(res)[0]).toMatchObject({
        prixMinGros: 180_000,
      });
    });
  });

  describe('la vente', () => {
    it('sans tarif : DETAIL, au prix détail, comme avant', async () => {
      const res = await sell(
        [{ productId: HUILE, quantiteSaisie: 1 }],
        20_000,
      ).expect(201);
      expect(data<SaleBody>(res).lignes[0]).toMatchObject({
        tarif: 'DETAIL',
        prixIndicatif: 20_000,
        prixUnitaire: 20_000,
      });
    });

    it('au tarif gros : le prix négocié est gardé avec son tarif', async () => {
      const res = await sell(
        [
          {
            productId: HUILE,
            quantiteSaisie: 1,
            tarif: 'GROS',
            prixUnitaire: 17_000,
          },
        ],
        17_000,
      ).expect(201);
      expect(data<SaleBody>(res).lignes[0]).toMatchObject({
        tarif: 'GROS',
        prixIndicatif: 20_000,
        prixUnitaire: 17_000,
      });
    });

    it('un carton au tarif gros', async () => {
      const res = await sell(
        [
          {
            productId: HUILE,
            packagingId: '00000000-0000-4000-8000-00000000e101',
            quantiteSaisie: 1,
            tarif: 'GROS',
            prixUnitaire: 195_000,
          },
        ],
        195_000,
      ).expect(201);
      expect(data<SaleBody>(res).lignes[0]).toMatchObject({
        tarif: 'GROS',
        prixIndicatif: 240_000,
      });
    });

    it('vendeur : 16 000 passe en gros (minimum 15 500) mais pas en détail (minimum 18 000)', async () => {
      await sell(
        [
          {
            productId: HUILE,
            quantiteSaisie: 1,
            tarif: 'GROS',
            prixUnitaire: 16_000,
          },
        ],
        16_000,
      ).expect(201);
      const refused = await sell(
        [
          {
            productId: HUILE,
            quantiteSaisie: 1,
            tarif: 'DETAIL',
            prixUnitaire: 16_000,
          },
        ],
        16_000,
      ).expect(403);
      expect(code(refused)).toBe('PRICE_BELOW_MIN');
      expect((refused.body as ErrorBody).error.details).toMatchObject({
        prixMin: 18_000,
        tarif: 'DETAIL',
      });
    });

    it('vendeur : sous le minimum gros, refusé ; admin : accepté', async () => {
      const lignes = [
        {
          productId: HUILE,
          quantiteSaisie: 1,
          tarif: 'GROS',
          prixUnitaire: 15_000,
        },
      ];
      const refused = await sell(lignes, 15_000).expect(403);
      expect(code(refused)).toBe('PRICE_BELOW_MIN');
      await sell(lignes, 15_000, admin).expect(201);
    });

    it('le prix n’est jamais cru sur parole : un tarif inconnu est refusé', async () => {
      await sell(
        [{ productId: HUILE, quantiteSaisie: 1, tarif: 'DEMI_GROS' }],
        20_000,
      ).expect(400);
    });

    it('le stock baisse pareil, quel que soit le tarif', async () => {
      const avant = await stockOf(HUILE);
      await sell(
        [
          {
            productId: HUILE,
            quantiteSaisie: 3,
            tarif: 'GROS',
            prixUnitaire: 17_000,
          },
        ],
        51_000,
      ).expect(201);
      expect(await stockOf(HUILE)).toBe(avant - 3);
      await sell(
        [{ productId: HUILE, quantiteSaisie: 3, tarif: 'DETAIL' }],
        60_000,
      ).expect(201);
      expect(await stockOf(HUILE)).toBe(avant - 6);
      const movements = await prisma.stockMovement.findMany({
        where: { productId: HUILE, type: 'VENTE' },
        orderBy: { occurredAt: 'desc' },
        take: 2,
      });
      expect(
        new Set(movements.map((m) => Number(m.quantite.toString()))),
      ).toEqual(new Set([-3]));
    });

    it('une ligne gros et une ligne détail dans la même vente', async () => {
      const res = await sell(
        [
          {
            productId: HUILE,
            quantiteSaisie: 2,
            tarif: 'GROS',
            prixUnitaire: 17_000,
          },
          { productId: HUILE, quantiteSaisie: 1, tarif: 'DETAIL' },
        ],
        54_000,
      ).expect(201);
      expect(
        data<SaleBody>(res)
          .lignes.map((l) => l.tarif)
          .sort(),
      ).toEqual(['DETAIL', 'GROS']);
      expect(data<SaleBody>(res).total).toBe(54_000);
    });

    it('une vente d’avant les tarifs reste lisible : tarif vide', async () => {
      const vente = await prisma.sale.findFirstOrThrow({
        where: { boutiqueId },
      });
      const item = await prisma.saleItem.findFirstOrThrow({
        where: { saleId: vente.id },
      });
      await prisma.saleItem.update({
        where: { id: item.id },
        data: { tarif: null },
      });
      const res = await request(server)
        .get(`/api/v1/sales/${vente.id}`)
        .set(auth(admin))
        .expect(200);
      expect(data<SaleBody>(res).lignes.some((l) => l.tarif === null)).toBe(
        true,
      );
    });
  });

  describe('l’appareil du vendeur', () => {
    it('reçoit les prix gros et minimums, jamais le coût de revient', async () => {
      const res = await request(server)
        .get('/api/v1/sync/pull')
        .set(auth(vendeur))
        .expect(200);
      const page = data<{
        produits: (ProductBody & { id: string })[];
        conditionnements: { prixMinGros: number | null }[];
      }>(res);
      const huile = page.produits.find((p) => p.id === HUILE);
      expect(huile).toMatchObject({
        prixMinGros: 15_500,
        prixMin: 18_000,
      });
      expect(huile?.prixAchat).toBeUndefined();
      expect(huile?.coutRevient).toBeUndefined();
      expect(page.conditionnements[0]).toMatchObject({
        prixMinGros: 180_000,
      });
    });

    it('vente hors ligne sous le minimum gros : gardée au prix payé, « à vérifier »', async () => {
      const id = randomUUID();
      const res = await request(server)
        .post('/api/v1/sync/push')
        .set(auth(vendeur))
        .send({
          operations: [
            {
              opId: randomUUID(),
              type: 'sale.create',
              entityId: id,
              occurredAt: new Date().toISOString(),
              payload: {
                lignes: [
                  {
                    productId: HUILE,
                    quantiteSaisie: 1,
                    tarif: 'GROS',
                    prixUnitaire: 15_000,
                  },
                ],
                paiements: [{ moyen: 'ESPECES', montant: 15_000 }],
              },
            },
          ],
        })
        .expect(200);
      const resultat = data<{ resultats: { statut: string }[] }>(res)
        .resultats[0];
      expect(resultat?.statut).toBe('A_VERIFIER');
      const vente = await prisma.sale.findUniqueOrThrow({ where: { id } });
      expect(vente.total).toBe(15_000n);
      const anomalies = await prisma.anomaly.findMany({
        where: { entityId: id },
      });
      expect(anomalies.map((a) => a.type)).toEqual(['PRIX_DIFFERENT']);
      expect(anomalies[0]?.message).toContain('de gros');
    });

    it('vente hors ligne au minimum gros : rien à vérifier', async () => {
      const id = randomUUID();
      const res = await request(server)
        .post('/api/v1/sync/push')
        .set(auth(vendeur))
        .send({
          operations: [
            {
              opId: randomUUID(),
              type: 'sale.create',
              entityId: id,
              occurredAt: new Date().toISOString(),
              payload: {
                lignes: [
                  {
                    productId: HUILE,
                    quantiteSaisie: 1,
                    tarif: 'GROS',
                    prixUnitaire: 15_500,
                  },
                ],
                paiements: [{ moyen: 'ESPECES', montant: 15_500 }],
              },
            },
          ],
        })
        .expect(200);
      expect(
        data<{ resultats: { statut: string }[] }>(res).resultats[0]?.statut,
      ).toBe('APPLIQUEE');
    });
  });

  describe('les rapports', () => {
    it('ventes par tarif : détail, gros, puis non classé (ventes d’avant)', async () => {
      const res = await request(server)
        .get('/api/v1/reports/sales')
        .set(auth(admin))
        .expect(200);
      const parTarif = data<{
        parTarif: { tarif: string | null; ventes: number; montant: number }[];
      }>(res).parTarif;
      expect(parTarif.map((t) => t.tarif)).toEqual(['DETAIL', 'GROS', null]);
      for (const t of parTarif) {
        expect(t.ventes).toBeGreaterThan(0);
        expect(t.montant).toBeGreaterThan(0);
      }
    });

    it('prix pratiqués : par tarif, avec le prix le plus bas et le plus haut', async () => {
      const res = await request(server)
        .get('/api/v1/reports/prices')
        .set(auth(admin))
        .expect(200);
      const lignes = data<{
        lignes: {
          productId: string;
          tarif: string | null;
          prixBas: number;
          prixMoyen: number;
          prixHaut: number;
        }[];
      }>(res).lignes.filter((l) => l.productId === HUILE);
      const gros = lignes.find((l) => l.tarif === 'GROS');
      expect(gros).toBeDefined();
      expect(gros?.prixBas).toBeLessThanOrEqual(gros?.prixMoyen ?? 0);
      expect(gros?.prixMoyen).toBeLessThanOrEqual(gros?.prixHaut ?? 0);
      expect(gros?.prixBas).toBeGreaterThanOrEqual(15_500);
      expect(lignes.some((l) => l.tarif === 'DETAIL')).toBe(true);
    });

    it('l’export Excel des ventes montre « Par tarif » et les prix les plus bas et les plus hauts', async () => {
      const res = await request(server)
        .get('/api/v1/reports/sales?format=xlsx')
        .set(auth(admin))
        .buffer(true)
        .parse((r, callback) => {
          const chunks: Buffer[] = [];
          r.on('data', (chunk: Buffer) => chunks.push(chunk));
          r.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const sheet = await readSheet(res.body as Buffer);
      const lines = sheet.map((row) => row.filter((x) => x !== null).join('|'));
      expect(lines).toContain('Par tarif');
      expect(lines.some((l) => l.startsWith('Détail|'))).toBe(true);
      expect(lines.some((l) => l.startsWith('Gros|'))).toBe(true);
      expect(lines.some((l) => l.startsWith('Non classé|'))).toBe(true);
      expect(lines).toContain('Prix pratiqués par produit');
    });
  });
});
