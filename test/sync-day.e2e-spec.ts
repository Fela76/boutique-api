/**
 * O-04 — test de coupure : une journée de ventes faite hors ligne sur DEUX appareils, envoyée au
 * serveur dans le désordre, avec des envois répétés, perdus puis refaits et des envois simultanés.
 * Exigence : 0 perte, 0 doublon, stock exact, numéros de reçu uniques. Jamais sur Neon : la base est
 * vidée au démarrage.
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
const SALES_PER_DEVICE = 60;

interface Envelope<T> {
  success: boolean;
  data: T;
}
interface Op {
  opId: string;
  type: string;
  entityId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  userId?: string;
}
interface Result {
  opId: string;
  statut: string;
}

/** Une suite pseudo-aléatoire fixe : le test rejoue toujours la même journée. */
function rng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

describe('O-04 — une journée hors ligne sur deux appareils (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  const tokens: string[] = [];
  const queues: Op[][] = [[], []];
  const sold = new Map<string, number>();
  const cancelled = new Set<string>();
  const INITIAL = 500;
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const PRODUCTS = [1, 2, 3].map(
    (n) => `00000000-0000-4000-8000-00000000d00${n}`,
  );
  const PRICES = [2_500, 1_000, 12_000];
  let boutiqueId = '';
  const random = rng(20_261_203);

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const push = async (token: string, operations: Op[]): Promise<Result[]> =>
    data<{ resultats: Result[] }>(
      await request(server)
        .post('/api/v1/sync/push')
        .set(auth(token))
        .send({ operations })
        .expect(200),
    ).resultats;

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

  /** Une vente comme l'appareil la met en file : identifiant créé sur place, heure réelle, pas de prix. */
  function saleOp(customerId: string | null): Op {
    const lignes: { productId: string; quantiteSaisie: number }[] = [];
    let total = 0;
    const count = 1 + Math.floor(random() * 3);
    const chosen = new Set<number>();
    while (chosen.size < count)
      chosen.add(Math.floor(random() * PRODUCTS.length));
    for (const index of chosen) {
      const quantite = 1 + Math.floor(random() * 4);
      lignes.push({
        productId: PRODUCTS[index] ?? '',
        quantiteSaisie: quantite,
      });
      total += quantite * (PRICES[index] ?? 0);
    }
    const credit = customerId !== null && random() < 0.3;
    const id = randomUUID();
    for (const l of lignes)
      sold.set(id, (sold.get(id) ?? 0) + l.quantiteSaisie);
    return {
      opId: randomUUID(),
      type: 'sale.create',
      entityId: id,
      occurredAt: new Date(
        Date.now() - Math.floor(random() * 3_600_000),
      ).toISOString(),
      payload: {
        ...(customerId !== null ? { customerId } : {}),
        lignes,
        paiements: credit
          ? [{ moyen: 'ESPECES', montant: Math.floor(total / 2) }]
          : [
              { moyen: 'ESPECES', montant: Math.floor(total / 2) },
              { moyen: 'ORANGE_MONEY', montant: total - Math.floor(total / 2) },
            ],
      },
    };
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
        {
          boutiqueId,
          nom: 'Fodé',
          identifiant: '622000333',
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    const adminUser = await prisma.user.findFirstOrThrow({
      where: { boutiqueId, identifiant: '622000111' },
    });
    const devices = await Promise.all(
      ['A1', 'A2'].map((code) =>
        prisma.device.create({
          data: { boutiqueId, code, nom: `Caisse ${code}` },
        }),
      ),
    );
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.createMany({
      data: PRODUCTS.map((id, i) => ({
        id,
        boutiqueId,
        unitId: UNITE,
        nom: `Produit ${i + 1}`,
        prixVente: BigInt(PRICES[i] ?? 0),
        coutRevient: 500n,
      })),
    });
    for (const productId of PRODUCTS) {
      await prisma.$transaction((tx) =>
        ledger.record(tx, {
          boutiqueId,
          productId,
          type: 'RECEPTION',
          quantite: INITIAL,
          userId: adminUser.id,
          occurredAt: new Date(),
        }),
      );
    }
    admin = await login('622000111');
    tokens.push(await login('622000222', devices[0]?.id));
    tokens.push(await login('622000333', devices[1]?.id));
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('prépare la journée : chaque appareil crée un client puis enchaîne ses ventes (ordre de la file)', () => {
    for (const [index, queue] of queues.entries()) {
      const customerId = randomUUID();
      queue.push({
        opId: randomUUID(),
        type: 'customer.create',
        entityId: customerId,
        occurredAt: new Date().toISOString(),
        payload: { nom: `Client de l'appareil ${index + 1}` },
      });
      for (let i = 0; i < SALES_PER_DEVICE; i += 1) {
        queue.push(saleOp(i % 4 === 0 ? customerId : null));
      }
    }
    expect(queues.map((q) => q.length)).toEqual([
      SALES_PER_DEVICE + 1,
      SALES_PER_DEVICE + 1,
    ]);
  });

  it('envois en désordre : lots recoupés, doublons, réponses « perdues » puis tout renvoyé, appareils en même temps', async () => {
    // Chaque appareil envoie par lots de 25, mais « perd la réponse » et renvoie un lot qui recoupe le
    // précédent ; un envoi sur trois est dupliqué en parallèle ; les deux appareils partent ensemble.
    const send = async (device: number): Promise<void> => {
      const queue = queues[device] ?? [];
      const token = tokens[device] ?? '';
      for (let from = 0; from < queue.length; from += 25) {
        const batch = queue.slice(from, from + 25);
        await push(token, batch);
        if (random() < 0.5) {
          // Réponse perdue : l'appareil ne sait pas, il renvoie le lot précédent et celui-ci.
          await push(token, queue.slice(Math.max(0, from - 10), from + 25));
        }
        if (random() < 0.33) {
          await Promise.all([push(token, batch), push(token, batch)]);
        }
      }
      // Dernier réflexe de l'appareil : tout renvoyer d'un coup.
      await push(token, queue.slice(0, 100));
    };
    await Promise.all([send(0), send(1)]);

    // Encore un tour complet des deux appareils, simultané : rien ne doit changer.
    const final = await Promise.all([
      push(tokens[0] ?? '', queues[0] ?? []),
      push(tokens[1] ?? '', queues[1] ?? []),
    ]);
    for (const results of final) {
      expect(
        results.every(
          (r) => r.statut === 'APPLIQUEE' || r.statut === 'A_VERIFIER',
        ),
      ).toBe(true);
    }
  }, 280_000);

  it('0 perte, 0 doublon : chaque vente existe une seule fois', async () => {
    const expectedIds = queues
      .flat()
      .filter((o) => o.type === 'sale.create')
      .map((o) => o.entityId);

    const rows = await prisma.sale.findMany({
      where: { boutiqueId },
      select: { id: true },
    });

    expect(rows).toHaveLength(2 * SALES_PER_DEVICE);
    expect(new Set(rows.map((r) => r.id))).toEqual(new Set(expectedIds));
    expect(await prisma.customer.count({ where: { boutiqueId } })).toBe(2);
    const total = await prisma.syncOperation.count({ where: { boutiqueId } });
    expect(total).toBe(queues.flat().length);
  });

  it('numéros de reçu : uniques, au nom de l’appareil, sans trou (A1-000001…, A2-000001…)', async () => {
    const rows = await prisma.sale.findMany({
      where: { boutiqueId },
      select: { numero: true },
    });

    const numeros = rows.map((r) => r.numero);
    expect(new Set(numeros).size).toBe(numeros.length);
    for (const code of ['A1', 'A2']) {
      const mine = numeros
        .filter((n) => n.startsWith(`${code}-`))
        .map((n) => Number(n.split('-')[1]))
        .sort((a, b) => a - b);
      expect(mine).toEqual(
        Array.from({ length: SALES_PER_DEVICE }, (_, i) => i + 1),
      );
    }
  });

  it('stock exact : départ − tout ce qui a été vendu, mouvement par mouvement', async () => {
    const sales = queues.flat().filter((o) => o.type === 'sale.create');
    const perProduct = new Map<string, number>();
    for (const op of sales) {
      for (const line of op.payload['lignes'] as {
        productId: string;
        quantiteSaisie: number;
      }[]) {
        perProduct.set(
          line.productId,
          (perProduct.get(line.productId) ?? 0) + line.quantiteSaisie,
        );
      }
    }

    for (const productId of PRODUCTS) {
      const stock = await prisma.productStock.findUniqueOrThrow({
        where: { productId },
      });
      expect(Number(stock.quantite.toString())).toBe(
        INITIAL - (perProduct.get(productId) ?? 0),
      );
      const movements = await prisma.stockMovement.findMany({
        where: { productId, type: 'VENTE' },
      });
      expect(movements).toHaveLength(
        sales.filter((o) =>
          (o.payload['lignes'] as { productId: string }[]).some(
            (l) => l.productId === productId,
          ),
        ).length,
      );
      // Le stock en cache = la somme des mouvements (RG-02).
      const sum = await prisma.stockMovement.aggregate({
        where: { productId },
        _sum: { quantite: true },
      });
      expect(Number(sum._sum.quantite?.toString() ?? '0')).toBe(
        Number(stock.quantite.toString()),
      );
    }
  });

  it('les anomalies « stock négatif » ne sont créées qu’une fois par vente concernée', async () => {
    const anomalies = await prisma.anomaly.findMany({
      where: { boutiqueId, type: 'STOCK_NEGATIF' },
      select: { entityId: true },
    });

    expect(new Set(anomalies.map((a) => a.entityId)).size).toBe(
      anomalies.length,
    );
  });

  it('la dette de chaque client = les restes dus de ses ventes ; l’argent encaissé est exact', async () => {
    const sums = await prisma.sale.aggregate({
      where: { boutiqueId },
      _sum: { total: true, montantRegle: true, resteDu: true },
    });

    expect(Number(sums._sum.total ?? 0n)).toBe(
      Number(sums._sum.montantRegle ?? 0n) + Number(sums._sum.resteDu ?? 0n),
    );
    const payments = await prisma.salePayment.aggregate({
      _sum: { montant: true },
    });
    expect(Number(payments._sum.montant ?? 0n)).toBe(
      Number(sums._sum.montantRegle ?? 0n),
    );
  });

  it('l’admin annule deux ventes hors ligne ; l’annulation envoyée deux fois ne remet le stock qu’une fois', async () => {
    const targets =
      queues[0]?.filter((o) => o.type === 'sale.create').slice(0, 2) ?? [];
    const before = new Map<string, number>();
    for (const productId of PRODUCTS) {
      before.set(
        productId,
        Number(
          (
            await prisma.productStock.findUniqueOrThrow({
              where: { productId },
            })
          ).quantite.toString(),
        ),
      );
    }
    const cancels: Op[] = targets.map((t) => ({
      opId: randomUUID(),
      type: 'sale.cancel',
      entityId: t.entityId,
      occurredAt: new Date().toISOString(),
      payload: { motif: 'Erreur de saisie' },
    }));

    await push(admin, cancels);
    await push(admin, cancels);
    await Promise.all([push(admin, cancels), push(admin, cancels)]);

    const give = new Map<string, number>();
    for (const t of targets) {
      cancelled.add(t.entityId);
      for (const line of t.payload['lignes'] as {
        productId: string;
        quantiteSaisie: number;
      }[]) {
        give.set(
          line.productId,
          (give.get(line.productId) ?? 0) + line.quantiteSaisie,
        );
      }
    }
    for (const productId of PRODUCTS) {
      const stock = await prisma.productStock.findUniqueOrThrow({
        where: { productId },
      });
      expect(Number(stock.quantite.toString())).toBe(
        (before.get(productId) ?? 0) + (give.get(productId) ?? 0),
      );
    }
    expect(
      await prisma.sale.count({ where: { boutiqueId, statut: 'ANNULEE' } }),
    ).toBe(2);
    expect(
      await prisma.stockMovement.count({ where: { type: 'ANNULATION_VENTE' } }),
    ).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it('tout renvoyer une dernière fois, un lendemain : rien ne bouge (idempotence complète)', async () => {
    const salesBefore = await prisma.sale.count({ where: { boutiqueId } });
    const movementsBefore = await prisma.stockMovement.count();
    const opsBefore = await prisma.syncOperation.count();

    for (const device of [0, 1]) {
      await push(tokens[device] ?? '', (queues[device] ?? []).slice(0, 100));
    }

    expect(await prisma.sale.count({ where: { boutiqueId } })).toBe(
      salesBefore,
    );
    expect(await prisma.stockMovement.count()).toBe(movementsBefore);
    expect(await prisma.syncOperation.count()).toBe(opsBefore);
  }, 120_000);
});
