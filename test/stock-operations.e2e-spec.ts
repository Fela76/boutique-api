/**
 * S-03 : sorties hors vente et corrections de stock, de bout en bout, sur une vraie
 * base PostgreSQL. Jamais sur Neon ni sur la base de développement : la base est
 * vidée au démarrage.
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
import { StockLedger } from '../src/modules/stock/stock-ledger';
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

interface Movement {
  id: string;
  type: string;
  quantite: number;
  stockAvant: number;
  stockApres: number;
  coutUnitaire: number;
  valeur: number;
  motif: string | null;
  precision: string | null;
  fournisseurId: string | null;
  utilisateur: { id: string };
}

interface Correction {
  ecart: number;
  valeurEcart: number;
  mouvement: Movement | null;
}

describe('Sorties et corrections de stock (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: StockLedger;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const kgId = '00000000-0000-4000-8000-0000000000a2';
  const SAVON = '00000000-0000-4000-8000-000000000601';
  const RIZ = '00000000-0000-4000-8000-000000000602';
  const FILE = '00000000-0000-4000-8000-000000000603';
  const VOISIN = '00000000-0000-4000-8000-000000000604';
  const FOURNISSEUR = '00000000-0000-4000-8000-000000000701';
  const FOURNISSEUR_VOISIN = '00000000-0000-4000-8000-000000000702';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = (path: string, body: object, token = admin) =>
    request(server).post(`/api/v1/stock/${path}`).set(auth(token)).send(body);
  const exit = (body: object, token = admin) => post('exits', body, token);
  const correct = (body: object, token = admin) =>
    post('corrections', body, token);

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );

  const movementCount = (productId: string) =>
    prisma.stockMovement.count({ where: { productId } });

  async function sumOfMovements(productId: string): Promise<number> {
    const rows = await prisma.$queryRaw<{ total: string | null }[]>`
      SELECT COALESCE(SUM("quantite"), 0)::text AS total
      FROM "stock_movements" WHERE "product_id" = ${productId}::uuid`;
    return Number(rows[0]?.total ?? 0);
  }

  function receive(productId: string, quantite: number) {
    return prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId,
        productId,
        type: 'RECEPTION',
        quantite,
        userId: adminUserId,
        occurredAt: new Date(),
      }),
    );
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
    const autreUnit = '00000000-0000-4000-8000-0000000000b1';
    await prisma.unit.createMany({
      data: [
        { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
        { id: autreUnit, boutiqueId: autre.id, code: 'PIECE', nom: 'pièce' },
      ],
    });
    for (const [pid, nom, unit] of [
      [SAVON, 'Savon Lux', unitId],
      [RIZ, 'Riz en vrac', kgId],
      [FILE, 'Produit en file', unitId],
    ] as const) {
      await prisma.product.create({
        data: {
          id: pid,
          boutiqueId,
          unitId: unit,
          nom,
          prixVente: 2000n,
          coutRevient: 1000n,
        },
      });
    }
    await prisma.product.create({
      data: {
        id: VOISIN,
        boutiqueId: autre.id,
        unitId: autreUnit,
        nom: 'Produit voisin',
        prixVente: 1000n,
        coutRevient: 100n,
      },
    });
    await prisma.supplier.createMany({
      data: [
        { id: FOURNISSEUR, boutiqueId, nom: 'Grossiste Diallo' },
        {
          id: FOURNISSEUR_VOISIN,
          boutiqueId: autre.id,
          nom: 'Fournisseur voisin',
        },
      ],
    });
    await receive(SAVON, 34);
    await receive(RIZ, 20);
    await receive(FILE, 50);

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('droits', () => {
    it('exige une session, puis stock.adjust : le vendeur n’y a pas droit', async () => {
      await request(server).post('/api/v1/stock/exits').send({}).expect(401);
      await exit(
        { productId: SAVON, quantite: 1, motif: 'PRODUIT_MANQUANT' },
        vendeur,
      ).expect(403);
      await correct(
        { productId: SAVON, quantiteComptee: 1, motif: 'COMPTAGE' },
        vendeur,
      ).expect(403);
      expect(await stockOf(SAVON)).toBe(34);
    });
  });

  describe('POST /stock/exits', () => {
    it('crée une sortie : quantité négative, stock réduit, valeur au coût de revient', async () => {
      const res = await exit({
        productId: SAVON,
        quantite: 3,
        motif: 'PRODUIT_ENDOMMAGE',
      }).expect(201);

      expect((res.body as Envelope<Movement>).data).toMatchObject({
        type: 'SORTIE',
        quantite: -3,
        stockAvant: 34,
        stockApres: 31,
        coutUnitaire: 1000,
        valeur: -3000,
        motif: 'PRODUIT_ENDOMMAGE',
        utilisateur: { id: adminUserId },
      });
      expect(await stockOf(SAVON)).toBe(31);
    });

    it('la sortie apparaît dans la liste des mouvements, annulable', async () => {
      const res = await request(server)
        .get('/api/v1/stock/movements?type=SORTIE')
        .set(auth(admin))
        .expect(200);

      const items = (
        res.body as Envelope<(Movement & { annulable: boolean })[]>
      ).data;
      expect(items[0]).toMatchObject({ quantite: -3, annulable: true });
    });

    it('« Autre » exige une précision : REASON_INVALID', async () => {
      const res = await exit({
        productId: SAVON,
        quantite: 1,
        motif: 'AUTRE',
      }).expect(422);

      expect((res.body as ErrorBody).error.code).toBe('REASON_INVALID');
      await exit({
        productId: SAVON,
        quantite: 1,
        motif: 'AUTRE',
        precision: 'Offert à un voisin',
      }).expect(201);
      expect(await stockOf(SAVON)).toBe(30);
    });

    it('une unité entière refuse une quantité décimale, une unité décimale l’accepte', async () => {
      const refused = await exit({
        productId: SAVON,
        quantite: 1.5,
        motif: 'PRODUIT_MANQUANT',
      }).expect(422);
      expect((refused.body as ErrorBody).error).toMatchObject({
        code: 'DECIMAL_NOT_ALLOWED',
        details: { unit: 'pièce' },
      });

      const res = await exit({
        productId: RIZ,
        quantite: 2.5,
        motif: 'CONSOMMATION_BOUTIQUE',
      }).expect(201);
      expect((res.body as Envelope<Movement>).data.stockApres).toBe(17.5);
      expect(await stockOf(RIZ)).toBe(17.5);
    });

    it('retour au fournisseur : le fournisseur est facultatif', async () => {
      const without = await exit({
        productId: SAVON,
        quantite: 1,
        motif: 'RETOUR_FOURNISSEUR',
      }).expect(201);
      expect(
        (without.body as Envelope<Movement>).data.fournisseurId,
      ).toBeNull();

      const withSupplier = await exit({
        productId: SAVON,
        quantite: 1,
        motif: 'RETOUR_FOURNISSEUR',
        supplierId: FOURNISSEUR,
      }).expect(201);
      expect((withSupplier.body as Envelope<Movement>).data.fournisseurId).toBe(
        FOURNISSEUR,
      );
    });

    it('le fournisseur d’une autre boutique est introuvable, et il n’a pas de sens hors retour', async () => {
      const before = await stockOf(SAVON);

      await exit({
        productId: SAVON,
        quantite: 1,
        motif: 'RETOUR_FOURNISSEUR',
        supplierId: FOURNISSEUR_VOISIN,
      }).expect(404);
      const res = await exit({
        productId: SAVON,
        quantite: 1,
        motif: 'PRODUIT_MANQUANT',
        supplierId: FOURNISSEUR,
      }).expect(422);

      expect((res.body as ErrorBody).error.code).toBe('REASON_INVALID');
      expect(await stockOf(SAVON)).toBe(before);
    });

    it('un produit d’une autre boutique ou inconnu : 404, rien n’est écrit', async () => {
      await exit({
        productId: VOISIN,
        quantite: 1,
        motif: 'PRODUIT_MANQUANT',
      }).expect(404);
      await exit({
        productId: '00000000-0000-4000-8000-0000000009ff',
        quantite: 1,
        motif: 'PRODUIT_MANQUANT',
      }).expect(404);
      expect(await movementCount(VOISIN)).toBe(0);
    });

    it('refuse une demande mal formée : 400', async () => {
      const valid = {
        productId: SAVON,
        quantite: 1,
        motif: 'PRODUIT_MANQUANT',
      };
      for (const bad of [
        { ...valid, quantite: 0 },
        { ...valid, quantite: -2 },
        { ...valid, quantite: 1.2345 },
        { ...valid, motif: 'VOL' },
        { ...valid, motif: 'COMPTAGE' },
        { ...valid, productId: 'pas-un-uuid' },
        { productId: SAVON, quantite: 1 },
        { ...valid, extra: true },
      ]) {
        await exit(bad).expect(400);
      }
    });

    it('une sortie plus grosse que le stock est permise : le stock devient négatif', async () => {
      const res = await exit({
        productId: FILE,
        quantite: 60,
        motif: 'DATE_DEPASSEE',
      }).expect(201);

      expect((res.body as Envelope<Movement>).data.stockApres).toBe(-10);
      await receive(FILE, 60);
    });

    it('trente sorties simultanées d’une unité : aucune perdue', async () => {
      const before = await stockOf(FILE);

      const results = await Promise.all(
        Array.from({ length: 30 }, () =>
          exit({
            productId: FILE,
            quantite: 1,
            motif: 'CONSOMMATION_BOUTIQUE',
          }),
        ),
      );

      expect(results.every((r) => r.status === 201)).toBe(true);
      expect(await stockOf(FILE)).toBe(before - 30);
      expect(await stockOf(FILE)).toBe(await sumOfMovements(FILE));
    });
  });

  describe('POST /stock/corrections', () => {
    it('calcule l’écart avec le stock du moment : compté 30, en stock 28, +2', async () => {
      const before = await stockOf(SAVON);

      const res = await correct({
        productId: SAVON,
        quantiteComptee: before + 2,
        motif: 'COMPTAGE',
      }).expect(201);
      const body = (res.body as Envelope<Correction>).data;

      expect(body).toMatchObject({ ecart: 2, valeurEcart: 2000 });
      expect(body.mouvement).toMatchObject({
        type: 'CORRECTION',
        quantite: 2,
        stockAvant: before,
        stockApres: before + 2,
        motif: 'COMPTAGE',
      });
      expect(await stockOf(SAVON)).toBe(before + 2);
    });

    it('un manque compté donne un écart négatif et sa valeur en GNF ; l’ancien chiffre reste visible', async () => {
      const before = await stockOf(SAVON);

      const res = await correct({
        productId: SAVON,
        quantiteComptee: before - 4,
        motif: 'PRODUIT_MANQUANT',
      }).expect(201);
      const body = (res.body as Envelope<Correction>).data;

      expect(body).toMatchObject({ ecart: -4, valeurEcart: -4000 });
      expect(body.mouvement?.stockAvant).toBe(before);
      expect(body.mouvement?.valeur).toBe(-4000);
    });

    it('comptage égal au stock : écart nul, aucun mouvement créé', async () => {
      const before = await stockOf(SAVON);
      const count = await movementCount(SAVON);

      const res = await correct({
        productId: SAVON,
        quantiteComptee: before,
        motif: 'COMPTAGE',
      }).expect(201);

      expect((res.body as Envelope<Correction>).data).toEqual({
        ecart: 0,
        valeurEcart: 0,
        mouvement: null,
      });
      expect(await movementCount(SAVON)).toBe(count);
    });

    it('compter zéro remet le stock à zéro ; une quantité décimale sur une unité décimale', async () => {
      await correct({
        productId: RIZ,
        quantiteComptee: 0,
        motif: 'COMPTAGE',
      }).expect(201);
      expect(await stockOf(RIZ)).toBe(0);

      const res = await correct({
        productId: RIZ,
        quantiteComptee: 12.25,
        motif: 'COMPTAGE',
      }).expect(201);
      expect((res.body as Envelope<Correction>).data.ecart).toBe(12.25);
    });

    it('un stock négatif compté à zéro : écart positif', async () => {
      await exit({
        productId: RIZ,
        quantite: 5,
        motif: 'DATE_DEPASSEE',
      }).expect(201);
      expect(await stockOf(RIZ)).toBe(7.25);
      await exit({
        productId: RIZ,
        quantite: 10,
        motif: 'DATE_DEPASSEE',
      }).expect(201);
      expect(await stockOf(RIZ)).toBe(-2.75);

      const res = await correct({
        productId: RIZ,
        quantiteComptee: 0,
        motif: 'ERREUR_SAISIE',
      }).expect(201);

      expect((res.body as Envelope<Correction>).data.ecart).toBe(2.75);
    });

    it('« Autre » exige une précision ; un motif de sortie ne convient pas à une correction', async () => {
      const autre = await correct({
        productId: SAVON,
        quantiteComptee: 5,
        motif: 'AUTRE',
      }).expect(422);
      expect((autre.body as ErrorBody).error.code).toBe('REASON_INVALID');

      await correct({
        productId: SAVON,
        quantiteComptee: 5,
        motif: 'CONSOMMATION_BOUTIQUE',
      }).expect(400);
      await correct({
        productId: SAVON,
        quantiteComptee: 5,
        motif: 'AUTRE',
        precision: 'Carton compté deux fois',
      }).expect(201);
    });

    it('refuse un comptage négatif, trop précis ou sur une unité entière décimale', async () => {
      const valid = { productId: SAVON, quantiteComptee: 5, motif: 'COMPTAGE' };
      await correct({ ...valid, quantiteComptee: -1 }).expect(400);
      await correct({ ...valid, quantiteComptee: 1.2345 }).expect(400);
      const res = await correct({ ...valid, quantiteComptee: 2.5 }).expect(422);
      expect((res.body as ErrorBody).error.code).toBe('DECIMAL_NOT_ALLOWED');
    });

    it('un produit d’une autre boutique : 404, rien n’est écrit', async () => {
      await correct({
        productId: VOISIN,
        quantiteComptee: 5,
        motif: 'COMPTAGE',
      }).expect(404);
      expect(await movementCount(VOISIN)).toBe(0);
    });

    it('deux corrections simultanées : le stock final est l’un des deux comptages, sans incohérence', async () => {
      const [a, b] = await Promise.all([
        correct({ productId: SAVON, quantiteComptee: 40, motif: 'COMPTAGE' }),
        correct({ productId: SAVON, quantiteComptee: 20, motif: 'COMPTAGE' }),
      ]);

      expect(a.status).toBe(201);
      expect(b.status).toBe(201);
      expect([20, 40]).toContain(await stockOf(SAVON));
      expect(await stockOf(SAVON)).toBe(await sumOfMovements(SAVON));
    });

    it('annuler une correction rend l’ancien stock (avec S-02)', async () => {
      const before = await stockOf(SAVON);
      const created = (
        (
          await correct({
            productId: SAVON,
            quantiteComptee: before + 7,
            motif: 'COMPTAGE',
          }).expect(201)
        ).body as Envelope<Correction>
      ).data.mouvement;

      await request(server)
        .post(`/api/v1/stock/movements/${created?.id}/reverse`)
        .set(auth(admin))
        .send({ motif: 'Erreur de comptage' })
        .expect(200);

      expect(await stockOf(SAVON)).toBe(before);
      expect(await stockOf(SAVON)).toBe(await sumOfMovements(SAVON));
    });
  });
});
