/**
 * S-02 : liste, détail et annulation des mouvements de stock, de bout en bout, sur
 * une vraie base PostgreSQL. Jamais sur Neon ni sur la base de développement : la
 * base est vidée au démarrage.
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
import type { StockMovementType } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StockLedger } from '../src/modules/stock/stock-ledger';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { page: number; limit: number; total: number; totalPages: number };
}

interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}

interface Movement {
  id: string;
  type: StockMovementType;
  quantite: number;
  stockAvant: number;
  stockApres: number;
  coutUnitaire: number;
  valeur: number;
  motif: string | null;
  precision: string | null;
  refType: string | null;
  refId: string | null;
  annuleMouvementId: string | null;
  annuleParId: string | null;
  annulable: boolean;
  produit: { id: string; nom: string; unite: string };
  utilisateur: { id: string; nom: string };
  occurredAt: string;
}

describe('Mouvements de stock (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: StockLedger;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  let vendeurUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const SAVON = '00000000-0000-4000-8000-000000000501';
  const RIZ = '00000000-0000-4000-8000-000000000502';
  const AUTRE = '00000000-0000-4000-8000-000000000503';
  let autreBoutiqueId = '';
  let autreMouvement = '';
  const ids = {
    reception: '',
    sortie: '',
    vente: '',
    inventaire: '',
    riz: '',
    inverse: '',
  };

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1/stock/movements${path}`).set(auth(token));
  const reverse = (id: string, motif = 'Erreur de saisie', token = admin) =>
    request(server)
      .post(`/api/v1/stock/movements/${id}/reverse`)
      .set(auth(token))
      .send({ motif });

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  function move(
    productId: string,
    type: StockMovementType,
    quantite: number,
    options: {
      userId?: string;
      occurredAt?: Date;
      boutique?: string;
      motif?: 'PRODUIT_ENDOMMAGE';
    } = {},
  ) {
    return prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId: options.boutique ?? boutiqueId,
        productId,
        type,
        quantite,
        userId: options.userId ?? adminUserId,
        occurredAt: options.occurredAt ?? new Date(),
        ...(options.motif !== undefined ? { motif: options.motif } : {}),
      }),
    );
  }

  const cached = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );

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
    const autre = await prisma.boutique.create({ data: { nom: 'Autre' } });
    autreBoutiqueId = autre.id;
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
    vendeurUserId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: VENDEUR_ID },
      })
    ).id;
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    const autreUnit = '00000000-0000-4000-8000-0000000000b1';
    await prisma.unit.create({
      data: {
        id: autreUnit,
        boutiqueId: autre.id,
        code: 'PIECE',
        nom: 'pièce',
      },
    });
    for (const [pid, nom, cout] of [
      [SAVON, 'Savon Lux', 1000n],
      [RIZ, 'Riz en vrac', 500n],
    ] as const) {
      await prisma.product.create({
        data: {
          id: pid,
          boutiqueId,
          unitId,
          nom,
          prixVente: 2000n,
          coutRevient: cout,
        },
      });
    }
    await prisma.product.create({
      data: {
        id: AUTRE,
        boutiqueId: autre.id,
        unitId: autreUnit,
        nom: 'Produit voisin',
        prixVente: 1000n,
        coutRevient: 100n,
      },
    });

    const day = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
    ids.reception = (
      await move(SAVON, 'RECEPTION', 10, { occurredAt: day(10) })
    ).id;
    ids.sortie = (
      await move(SAVON, 'SORTIE', -3, {
        occurredAt: day(5),
        motif: 'PRODUIT_ENDOMMAGE',
      })
    ).id;
    ids.vente = (
      await move(SAVON, 'VENTE', -2, {
        userId: vendeurUserId,
        occurredAt: day(2),
      })
    ).id;
    ids.inventaire = (
      await move(SAVON, 'INVENTAIRE', 1, { occurredAt: day(1) })
    ).id;
    ids.riz = (await move(RIZ, 'RECEPTION', 40, { occurredAt: day(3) })).id;
    autreMouvement = (
      await move(AUTRE, 'RECEPTION', 7, { boutique: autreBoutiqueId })
    ).id;

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('droits', () => {
    it('exige une session, puis stock.read ; l’annulation exige stock.reverse', async () => {
      await request(server).get('/api/v1/stock/movements').expect(401);
      await get('', vendeur).expect(403);
      await get(`/${ids.sortie}`, vendeur).expect(403);
      await reverse(ids.sortie, 'Erreur', vendeur).expect(403);
    });
  });

  describe('GET /stock/movements', () => {
    const list = async (query = '') =>
      (await get(query).expect(200)).body as Envelope<Movement[]>;

    it('liste les mouvements de la boutique, du plus récent au plus ancien', async () => {
      const body = await list('?limit=100');

      expect(body.data.map((m) => m.id)).toEqual([
        ids.inventaire,
        ids.vente,
        ids.riz,
        ids.sortie,
        ids.reception,
      ]);
      expect(body.meta).toMatchObject({ page: 1, limit: 100, total: 5 });
      expect(body.data.map((m) => m.id)).not.toContain(autreMouvement);
    });

    it('donne quantité, stock avant et après, valeur, produit, auteur et motif', async () => {
      const body = await list(`?type=SORTIE`);

      expect(body.data[0]).toMatchObject({
        id: ids.sortie,
        type: 'SORTIE',
        quantite: -3,
        stockAvant: 10,
        stockApres: 7,
        coutUnitaire: 1000,
        valeur: -3000,
        motif: 'PRODUIT_ENDOMMAGE',
        annulable: true,
        annuleParId: null,
        produit: { id: SAVON, nom: 'Savon Lux', unite: 'pièce' },
        utilisateur: { id: adminUserId, nom: 'Admin' },
      });
    });

    it('filtre par produit, type, utilisateur et nom', async () => {
      expect((await list(`?productId=${RIZ}`)).data).toHaveLength(1);
      expect((await list('?type=RECEPTION')).meta?.total).toBe(2);
      const byUser = await list(`?userId=${vendeurUserId}`);
      expect(byUser.data.map((m) => m.id)).toEqual([ids.vente]);
      expect((await list('?search=riz')).data.map((m) => m.id)).toEqual([
        ids.riz,
      ]);
    });

    it('filtre par période', async () => {
      const from = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
      const to = new Date(Date.now() - 1.5 * 24 * 60 * 60 * 1000).toISOString();

      const body = await list(
        `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );

      expect(body.data.map((m) => m.id)).toEqual([ids.vente, ids.riz]);
    });

    it('trie dans l’autre sens et pagine sans doublon', async () => {
      const asc = await list('?sortOrder=asc&limit=2&page=1');
      const next = await list('?sortOrder=asc&limit=2&page=2');

      expect(asc.data[0]?.id).toBe(ids.reception);
      expect(new Set([...asc.data, ...next.data].map((m) => m.id)).size).toBe(
        4,
      );
    });

    it('refuse un type, un identifiant ou une date invalides', async () => {
      await get('?type=BIZARRE').expect(400);
      await get('?productId=pas-un-uuid').expect(400);
      await get('?from=hier').expect(400);
    });
  });

  describe('GET /stock/movements/:id', () => {
    it('donne le détail, avec l’opération liée si elle existe', async () => {
      const res = await get(`/${ids.vente}`).expect(200);

      expect((res.body as Envelope<Movement>).data).toMatchObject({
        id: ids.vente,
        type: 'VENTE',
        quantite: -2,
        annulable: false,
        utilisateur: { nom: 'Vendeur' },
        appareil: null,
      });
    });

    it('un mouvement d’une autre boutique, inconnu ou mal écrit', async () => {
      await get(`/${autreMouvement}`).expect(404);
      await get('/00000000-0000-4000-8000-0000000009ff').expect(404);
      await get('/pas-un-uuid').expect(400);
    });
  });

  describe('POST /stock/movements/:id/reverse', () => {
    it('crée un mouvement inverse lié, sans rien supprimer, et rend le stock', async () => {
      const before = await cached(SAVON);

      const res = await reverse(ids.sortie, 'Erreur de saisie').expect(200);
      const inverse = (res.body as Envelope<Movement>).data;

      expect(inverse).toMatchObject({
        type: 'ANNULATION_MOUVEMENT',
        quantite: 3,
        stockAvant: before,
        stockApres: before + 3,
        coutUnitaire: 1000,
        motif: 'AUTRE',
        precision: 'Erreur de saisie',
        annuleMouvementId: ids.sortie,
        refType: 'stock_movement',
        refId: ids.sortie,
        annulable: false,
        utilisateur: { id: adminUserId },
      });
      expect(await cached(SAVON)).toBe(before + 3);
      ids.inverse = inverse.id;
    });

    it('l’original reste, marqué comme annulé et lié à son inverse', async () => {
      const original = (
        (await get(`/${ids.sortie}`).expect(200)).body as Envelope<Movement>
      ).data;

      expect(original).toMatchObject({
        id: ids.sortie,
        quantite: -3,
        annuleParId: ids.inverse,
        annulable: false,
      });
      expect(await prisma.stockMovement.count({ where: { boutiqueId } })).toBe(
        6,
      );
    });

    it('un mouvement ne s’annule qu’une fois : MOVEMENT_ALREADY_REVERSED', async () => {
      const res = await reverse(ids.sortie).expect(409);

      const body = res.body as ErrorBody;
      expect(body.error.code).toBe('MOVEMENT_ALREADY_REVERSED');
      expect(body.error.details).toEqual({ reversedById: ids.inverse });
    });

    it('une vente, un inventaire ou un mouvement inverse : MOVEMENT_NOT_REVERSIBLE', async () => {
      for (const id of [ids.vente, ids.inventaire, ids.inverse]) {
        const res = await reverse(id).expect(422);
        expect((res.body as ErrorBody).error.code).toBe(
          'MOVEMENT_NOT_REVERSIBLE',
        );
      }
    });

    it('le motif est obligatoire', async () => {
      await request(server)
        .post(`/api/v1/stock/movements/${ids.reception}/reverse`)
        .set(auth(admin))
        .send({})
        .expect(400);
      await reverse(ids.reception, ' ').expect(400);
      expect(await cached(SAVON)).toBe(9);
    });

    it('un mouvement d’une autre boutique ou inconnu : 404, rien n’est écrit', async () => {
      await reverse(autreMouvement).expect(404);
      await reverse('00000000-0000-4000-8000-0000000009ff').expect(404);
      expect(await cached(AUTRE)).toBe(7);
    });

    it('cinq annulations simultanées du même mouvement : une seule passe', async () => {
      const before = await cached(RIZ);

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          reverse(ids.riz, 'Réception en double'),
        ),
      );

      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([200, 409, 409, 409, 409]);
      expect(await cached(RIZ)).toBe(before - 40);
      expect(
        await prisma.stockMovement.count({
          where: { annuleMouvementId: ids.riz },
        }),
      ).toBe(1);
    });

    it('annuler une réception déjà vendue rend le stock négatif sans refuser', async () => {
      const added = await move(SAVON, 'RECEPTION', 4);
      await move(SAVON, 'VENTE', -50);

      const res = await reverse(added.id, 'Livraison refusée').expect(200);

      expect((res.body as Envelope<Movement>).data.stockApres).toBeLessThan(0);
    });
  });
});
