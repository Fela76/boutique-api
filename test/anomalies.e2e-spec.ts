/**
 * V-07 : les ventes « à vérifier » (OFF-03, SYN-07) sur une vraie base PostgreSQL.
 * Il touche au stock : le recomptage et l'annulation doivent être exacts.
 * Jamais sur Neon : la base est vidée au démarrage.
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
interface Anomaly {
  id: string;
  type: string;
  message: string;
  entityId: string;
  resolu: boolean;
  vente: { numero: string; total: number; vendeur: string } | null;
  produits: { productId: string; nom: string; stock: number }[];
}
interface Sale {
  id: string;
  statut: string;
}
interface ErrorBody {
  error: { code?: string };
}

describe('Ventes à vérifier (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const SAVON = '00000000-0000-4000-8000-00000000d001';
  const EAU = '00000000-0000-4000-8000-00000000d002';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));
  const resolve = (id: string, body: object, token = admin) =>
    request(server)
      .post(`/api/v1/anomalies/${id}/resolve`)
      .set(auth(token))
      .send(body);
  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );

  /** Vend `quantite` de `productId` et renvoie la vente et son anomalie (s'il y en a une). */
  async function sellOf(productId: string, quantite: number, prix: number) {
    const res = await request(server)
      .post('/api/v1/sales')
      .set(auth(vendeur))
      .send({
        lignes: [{ productId, quantiteSaisie: quantite }],
        paiements: [{ moyen: 'ESPECES', montant: prix * quantite }],
      })
      .expect(201);
    const sale = data<Sale>(res);
    const anomalies = await prisma.anomaly.findMany({
      where: { boutiqueId, entityId: sale.id },
    });
    return { sale, anomaly: anomalies[0] };
  }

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
    const adminUserId = (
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
          quantite: 10,
          userId: adminUserId,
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

  it('une vente qui ne rend pas le stock négatif ne laisse aucune anomalie', async () => {
    const { anomaly } = await sellOf(EAU, 2, 1_000);

    expect(anomaly).toBeUndefined();
  });

  it('une vente qui rend le stock négatif laisse une anomalie STOCK_NEGATIF, la vente reste valable', async () => {
    const { sale, anomaly } = await sellOf(SAVON, 12, 2_500);

    expect(anomaly).toMatchObject({ type: 'STOCK_NEGATIF', resolu: false });
    expect(anomaly?.message).toContain('Savon Lux (-2)');
    expect(
      (await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).statut,
    ).toBe('VALIDEE');
  });

  describe('lister et traiter', () => {
    it('exige anomalies.manage : le vendeur reçoit 403', async () => {
      await request(server).get('/api/v1/anomalies').expect(401);
      await get('/anomalies', vendeur).expect(403);
      await get('/anomalies/summary', vendeur).expect(403);
    });

    it('la liste donne la raison, la vente et le stock actuel de ses produits', async () => {
      const res = await get('/anomalies?resolu=false').expect(200);
      const [anomaly] = data<Anomaly[]>(res);

      expect(data<Anomaly[]>(res)).toHaveLength(1);
      expect(anomaly).toMatchObject({
        type: 'STOCK_NEGATIF',
        vente: { total: 30_000, vendeur: 'Aminata' },
        produits: [{ productId: SAVON, nom: 'Savon Lux', stock: -2 }],
      });
      expect((res.body as Envelope<Anomaly[]>).meta?.total).toBe(1);
      expect(
        data<{ aVerifier: number }>(
          await get('/anomalies/summary').expect(200),
        ),
      ).toEqual({
        aVerifier: 1,
      });
    });

    it('CORRIGER_STOCK : recompte le produit, mouvement CORRECTION motif COMPTAGE, anomalie traitée', async () => {
      const { anomaly } = await sellOf(SAVON, 5, 2_500);
      const id = anomaly?.id ?? '';

      const res = await resolve(id, {
        action: 'CORRIGER_STOCK',
        productId: SAVON,
        quantiteComptee: 4,
      }).expect(201);

      expect(data<Anomaly>(res).resolu).toBe(true);
      expect(await stockOf(SAVON)).toBe(4);
      const movement = await prisma.stockMovement.findFirstOrThrow({
        where: { productId: SAVON, type: 'CORRECTION' },
        orderBy: { occurredAt: 'desc' },
      });
      expect(movement.motif).toBe('COMPTAGE');
    });

    it('CORRIGER_STOCK sans produit ou avec un produit hors de la vente : 400, rien ne bouge', async () => {
      const { anomaly } = await sellOf(SAVON, 9, 2_500);
      const id = anomaly?.id ?? '';
      const before = await stockOf(SAVON);

      await resolve(id, { action: 'CORRIGER_STOCK' }).expect(400);
      await resolve(id, {
        action: 'CORRIGER_STOCK',
        productId: EAU,
        quantiteComptee: 1,
      }).expect(400);

      expect(await stockOf(SAVON)).toBe(before);
      expect(
        (await prisma.anomaly.findUniqueOrThrow({ where: { id } })).resolu,
      ).toBe(false);
    });

    it('ANNULER_VENTE : la vente est annulée, le stock revient, l’anomalie est traitée', async () => {
      const { sale, anomaly } = await sellOf(SAVON, 3, 2_500);
      const before = await stockOf(SAVON);

      await resolve(anomaly?.id ?? '', {
        action: 'ANNULER_VENTE',
        note: 'Doublon',
      }).expect(201);

      expect(
        (await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } }))
          .statut,
      ).toBe('ANNULEE');
      expect(await stockOf(SAVON)).toBe(before + 3);
      expect(
        (
          await prisma.anomaly.findUniqueOrThrow({
            where: { id: anomaly?.id ?? '' },
          })
        ).resolu,
      ).toBe(true);
    });

    it('ACCEPTER : vérifiée sans toucher à rien ; la traiter deux fois : ANOMALY_ALREADY_RESOLVED (409)', async () => {
      const open = data<Anomaly[]>(
        await get('/anomalies?resolu=false').expect(200),
      );
      const target = open[0];
      const before = await stockOf(SAVON);

      await resolve(target?.id ?? '', { action: 'ACCEPTER' }).expect(201);
      const again = await resolve(target?.id ?? '', {
        action: 'ACCEPTER',
      }).expect(409);

      expect((again.body as ErrorBody).error.code).toBe(
        'ANOMALY_ALREADY_RESOLVED',
      );
      expect(await stockOf(SAVON)).toBe(before);
    });

    it('le filtre « traitées » et le résumé suivent', async () => {
      const done = data<Anomaly[]>(
        await get('/anomalies?resolu=true').expect(200),
      );
      expect(done.every((a) => a.resolu)).toBe(true);
      expect(done.length).toBeGreaterThanOrEqual(3);
      const summary = data<{ aVerifier: number }>(
        await get('/anomalies/summary').expect(200),
      );
      const open = data<Anomaly[]>(
        await get('/anomalies?resolu=false').expect(200),
      );
      expect(summary.aVerifier).toBe(open.length);
    });

    it('refuse une action inconnue ou un type inconnu : 400 ; anomalie inconnue : 404', async () => {
      const any =
        data<Anomaly[]>(await get('/anomalies').expect(200))[0]?.id ?? '';
      await resolve(any, { action: 'SUPPRIMER' }).expect(400);
      await get('/anomalies?type=BIZARRE').expect(400);
      await resolve('00000000-0000-4000-8000-0000000fffff', {
        action: 'ACCEPTER',
      }).expect(404);
    });
  });
});
