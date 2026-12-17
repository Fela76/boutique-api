/**
 * Étape 5 du hors ligne : dépenses, annulations, inventaires et réglages, de bout en bout sur une vraie base PostgreSQL. C'est ce qui garantit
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

describe('Synchronisation — le reste du hors ligne (e2e)', () => {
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
      ],
    });
    for (const productId of [SAVON]) {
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

  describe('dépenses, annulations, inventaires et réglages faits hors ligne', () => {
    const op = (
      type: string,
      entityId: string,
      payload: object,
      occurredAt: string = new Date().toISOString(),
    ) => ({ opId: randomUUID(), type, entityId, occurredAt, payload });
    const LUNDI = '2026-01-05T10:00:00.000Z';
    let produit = '';
    let categorie = '';

    const statuts = async (operations: object[]) =>
      (await results(operations, admin)).map((r) => r.statut);
    const sortie = (quantite: number, occurredAt?: string) => {
      const id = randomUUID();
      return {
        id,
        op: op(
          'stock.exit',
          produit,
          { id, productId: produit, quantite, motif: 'PRODUIT_ENDOMMAGE' },
          occurredAt,
        ),
      };
    };
    const depense = async (): Promise<string> => {
      const id = randomUUID();
      expect(
        await statuts([
          op('expense.create', id, {
            categoryId: categorie,
            montant: 50_000,
            moyen: 'ESPECES',
            date: '2026-01-05',
          }),
        ]),
      ).toEqual(['APPLIQUEE']);
      return id;
    };
    const comptage = (quantiteComptee: number, compteLe: Date) => ({
      lignes: [
        {
          productId: produit,
          quantiteComptee,
          compteLe: compteLe.toISOString(),
        },
      ],
    });
    const ilYA = (minutes: number) => new Date(Date.now() - minutes * 60_000);

    beforeEach(async () => {
      produit = randomUUID();
      categorie = randomUUID();
      await prisma.product.create({
        data: {
          id: produit,
          boutiqueId,
          nom: `Huile ${produit.slice(0, 6)}`,
          unitId: UNITE,
          prixVente: 1_000n,
          prixAchat: 500n,
          coutRevient: 500n,
        },
      });
      await prisma.productStock.create({
        data: { productId: produit, boutiqueId, quantite: 40 },
      });
      await prisma.expenseCategory.create({
        data: { id: categorie, boutiqueId, nom: `Divers ${categorie}` },
      });
    });

    it('une dépense modifiée hors ligne', async () => {
      const id = await depense();
      expect(
        await statuts([
          op('expense.update', id, {
            montant: 60_000,
            avant: { montant: 50_000 },
          }),
        ]),
      ).toEqual(['APPLIQUEE']);
      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.montant).toBe(60_000n);
    });

    it('le même montant changé ailleurs après : le plus récent reste, et c’est signalé', async () => {
      const id = await depense();
      await prisma.expense.update({
        where: { id },
        data: { montant: 55_000n },
      });
      expect(
        await statuts([
          op(
            'expense.update',
            id,
            { montant: 60_000, avant: { montant: 50_000 } },
            LUNDI,
          ),
        ]),
      ).toEqual(['A_VERIFIER']);
      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.montant).toBe(55_000n);
    });

    it('annuler une dépense, même déjà annulée ailleurs', async () => {
      const id = await depense();
      const annuler = () =>
        op('expense.cancel', id, { motif: 'Saisie en double' });
      expect(await statuts([annuler(), annuler()])).toEqual([
        'APPLIQUEE',
        'APPLIQUEE',
      ]);
      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.annuleeLe).not.toBeNull();
    });

    it('modifier une dépense annulée entre-temps : elle reste annulée, à vérifier', async () => {
      const id = await depense();
      expect(
        await statuts([
          op('expense.cancel', id, { motif: 'Saisie en double' }),
          op('expense.update', id, {
            montant: 1,
            avant: { montant: 50_000 },
          }),
        ]),
      ).toEqual(['APPLIQUEE', 'A_VERIFIER']);
      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.montant).toBe(50_000n);
    });

    it('annuler une sortie de stock, une seule fois', async () => {
      const casse = sortie(5);
      const annuler = () =>
        op('stock.reverse', casse.id, { motif: 'Erreur de saisie' });
      expect(await statuts([casse.op])).toEqual(['APPLIQUEE']);
      expect(await stockOf(produit)).toBe(35);
      expect(await statuts([annuler(), annuler()])).toEqual([
        'APPLIQUEE',
        'APPLIQUEE',
      ]);
      expect(await stockOf(produit)).toBe(40);
    });

    it('un vendeur ne peut ni valider un inventaire, ni changer le plafond de remise', async () => {
      const sent = await results(
        [
          op('inventory.record', randomUUID(), comptage(1, new Date())),
          op('boutique.update', boutiqueId, { plafondRemisePct: 100 }),
        ],
        vendeur,
      );
      expect(sent.map((r) => r.statut)).toEqual(['REJETEE', 'REJETEE']);
      expect(await stockOf(produit)).toBe(40);
    });

    it('un inventaire fait hors ligne met le stock à ce qui a été compté', async () => {
      const id = randomUUID();
      expect(
        await statuts([op('inventory.record', id, comptage(38, new Date()))]),
      ).toEqual(['APPLIQUEE']);
      expect(await stockOf(produit)).toBe(38);
      const row = await prisma.inventory.findUniqueOrThrow({ where: { id } });
      expect(row.statut).toBe('VALIDE');
    });

    it('compté 40, puis 3 sortis avant la validation : il en reste 37, pas 40', async () => {
      expect(
        await statuts([
          sortie(3, ilYA(10).toISOString()).op,
          op('inventory.record', randomUUID(), comptage(40, ilYA(20))),
        ]),
      ).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(produit)).toBe(37);
    });

    it('sorti avant le comptage : le comptage en tient déjà compte', async () => {
      expect(
        await statuts([
          sortie(3, ilYA(30).toISOString()).op,
          op('inventory.record', randomUUID(), comptage(37, ilYA(20))),
        ]),
      ).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(produit)).toBe(37);
    });

    it('le même inventaire envoyé sous deux op_id : appliqué une fois', async () => {
      const id = randomUUID();
      const body = comptage(30, ilYA(20));
      expect(await statuts([op('inventory.record', id, body)])).toEqual([
        'APPLIQUEE',
      ]);
      expect(
        await statuts([sortie(2).op, op('inventory.record', id, body)]),
      ).toEqual(['APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(produit)).toBe(28);
      expect(await prisma.inventory.count({ where: { id } })).toBe(1);
    });

    it('un inventaire commencé en ligne, compté et validé hors ligne', async () => {
      await prisma.inventory.updateMany({
        where: { boutiqueId, statut: 'EN_COURS' },
        data: { statut: 'ABANDONNE' },
      });
      const created = await request(server)
        .post('/api/v1/inventories')
        .set(auth(admin))
        .send({})
        .expect(201);
      const { id } = data<{ id: string }>(created);
      expect(
        await statuts([
          op(
            'inventory.count',
            id,
            { productId: produit, quantiteComptee: 40 },
            ilYA(20).toISOString(),
          ),
          sortie(3, ilYA(10).toISOString()).op,
          op('inventory.validate', id, {}),
        ]),
      ).toEqual(['APPLIQUEE', 'APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(produit)).toBe(37);
    });

    it('retirer un comptage puis abandonner, hors ligne', async () => {
      await prisma.inventory.updateMany({
        where: { boutiqueId, statut: 'EN_COURS' },
        data: { statut: 'ABANDONNE' },
      });
      const created = await request(server)
        .post('/api/v1/inventories')
        .set(auth(admin))
        .send({})
        .expect(201);
      const { id } = data<{ id: string }>(created);
      expect(
        await statuts([
          op('inventory.count', id, {
            productId: produit,
            quantiteComptee: 1,
          }),
          op('inventory.uncount', id, { productId: produit }),
          op('inventory.abandon', id, {}),
        ]),
      ).toEqual(['APPLIQUEE', 'APPLIQUEE', 'APPLIQUEE']);
      expect(await stockOf(produit)).toBe(40);
      const row = await prisma.inventory.findUniqueOrThrow({ where: { id } });
      expect(row.statut).toBe('ABANDONNE');
    });

    it('une alerte « À vérifier » traitée hors ligne, même deux fois', async () => {
      const id = randomUUID();
      await prisma.anomaly.create({
        data: {
          id,
          boutiqueId,
          type: 'PRIX_DIFFERENT',
          entityType: 'sale',
          entityId: randomUUID(),
          message: 'Prix différent',
        },
      });
      const accepter = () => op('anomaly.resolve', id, { action: 'ACCEPTER' });
      expect(await statuts([accepter(), accepter()])).toEqual([
        'APPLIQUEE',
        'APPLIQUEE',
      ]);
      const row = await prisma.anomaly.findUniqueOrThrow({ where: { id } });
      expect(row.resolu).toBe(true);
    });

    it('le plafond de remise changé hors ligne', async () => {
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { plafondRemisePct: 5 },
      });
      expect(
        await statuts([
          op('boutique.update', boutiqueId, {
            plafondRemisePct: 10,
            avant: { plafondRemisePct: 5 },
          }),
        ]),
      ).toEqual(['APPLIQUEE']);
      const row = await prisma.boutique.findUniqueOrThrow({
        where: { id: boutiqueId },
      });
      expect(row.plafondRemisePct).toBe(10);
    });
  });
});
