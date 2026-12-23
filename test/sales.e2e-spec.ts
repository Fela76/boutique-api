/**
 * V-01 : le service de vente de bout en bout, sur une vraie base PostgreSQL. Il touche
 * au stock et à l'argent : prix figés, stock, remise, crédit et rejeu doivent être exacts.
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
import { StockLedger } from '../src/modules/stock/stock-ledger';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';
const VENDEUR2_ID = '622000333';

interface Envelope<T> {
  success: boolean;
  data: T;
}

interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}

interface Sale {
  id: string;
  numero: string;
  statut: string;
  vendeur: string;
  client: { id: string; nom: string } | null;
  lignes: {
    productId: string;
    nom: string;
    libelle: string;
    quantiteSaisie: number;
    quantite: number;
    prixUnitaire: number;
    totalLigne: number;
  }[];
  paiements: { moyen: string; montant: number; reference: string | null }[];
  sousTotal: number;
  remise: number;
  total: number;
  montantRegle: number;
  monnaieRendue: number;
  resteDu: number;
}

describe('Ventes — service de vente (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: StockLedger;
  let server: App;
  let admin = '';
  let vendeur = '';
  let vendeur2 = '';
  let boutiqueId = '';
  let adminUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const kgId = '00000000-0000-4000-8000-0000000000a2';
  const [SAVON, RIZ, EAU, ANCIEN, VOISIN] = [1, 2, 3, 4, 5].map(
    (n) => `00000000-0000-4000-8000-00000000d0${String(n).padStart(2, '0')}`,
  ) as [string, string, string, string, string];
  const CARTON = '00000000-0000-4000-8000-00000000e001';
  const PACK = '00000000-0000-4000-8000-00000000e002';
  const CLIENT = '00000000-0000-4000-8000-00000000c001';
  const CLIENT_INACTIF = '00000000-0000-4000-8000-00000000c002';
  const CLIENT_VOISIN = '00000000-0000-4000-8000-00000000c003';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const sell = (body: object, token = vendeur) =>
    request(server).post('/api/v1/sales').set(auth(token)).send(body);
  const getSale = (id: string, token = vendeur) =>
    request(server).get(`/api/v1/sales/${id}`).set(auth(token));
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;
  const cash = (montant: number) => [{ moyen: 'ESPECES', montant }];
  const piece = (
    productId: string,
    quantiteSaisie: number,
    extra: object = {},
  ) => ({
    productId,
    quantiteSaisie,
    ...extra,
  });

  const stockOf = async (productId: string): Promise<number> =>
    Number(
      (
        await prisma.productStock.findUnique({ where: { productId } })
      )?.quantite.toString() ?? 0,
    );
  const movements = (productId: string) =>
    prisma.stockMovement.findMany({
      where: { productId, type: 'VENTE' },
      orderBy: { occurredAt: 'asc' },
    });

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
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
          nom: 'Aminata',
          identifiant: VENDEUR_ID,
          passwordHash,
          role: 'VENDEUR',
        },
        {
          boutiqueId,
          nom: 'Fodé',
          identifiant: VENDEUR2_ID,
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
    const product = (
      id: string,
      nom: string,
      unit: string,
      prix: bigint,
      cout: bigint,
      actif = true,
    ) =>
      prisma.product.create({
        data: {
          id,
          boutiqueId,
          unitId: unit,
          nom,
          prixVente: prix,
          coutRevient: cout,
          actif,
        },
      });
    await product(SAVON, 'Savon Lux', unitId, 2_500n, 1_000n);
    await product(RIZ, 'Riz en vrac', kgId, 12_000n, 8_000n);
    await product(EAU, 'Eau 1,5 l', unitId, 1_000n, 400n);
    await product(ANCIEN, 'Ancien produit', unitId, 500n, 100n, false);
    await prisma.product.create({
      data: {
        id: VOISIN,
        boutiqueId: autre.id,
        unitId: autreUnit,
        nom: 'Voisin',
        prixVente: 1n,
      },
    });
    await prisma.productPackaging.createMany({
      data: [
        {
          id: CARTON,
          boutiqueId,
          productId: SAVON,
          nom: 'Carton',
          quantiteBase: 24,
          prixVente: 58_000n,
        },
        {
          id: PACK,
          boutiqueId,
          productId: SAVON,
          nom: 'Pack',
          quantiteBase: 6,
        },
      ],
    });
    await prisma.customer.createMany({
      data: [
        { id: CLIENT, boutiqueId, nom: 'Mariam Camara' },
        { id: CLIENT_INACTIF, boutiqueId, nom: 'Ancien client', actif: false },
        { id: CLIENT_VOISIN, boutiqueId: autre.id, nom: 'Client voisin' },
      ],
    });
    await receive(SAVON, 34);
    await receive(RIZ, 20);
    await receive(EAU, 100);

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
    vendeur2 = await login(VENDEUR2_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    await request(server).post('/api/v1/sales').send({}).expect(401);
    await request(server)
      .get('/api/v1/sales/00000000-0000-4000-8000-0000000fffff')
      .expect(401);
  });

  describe('une vente simple', () => {
    let sale: Sale;

    it('3 savons à 2 500 payés en espèces : prix du produit, total, numéro, stock réduit', async () => {
      const res = await sell({
        lignes: [piece(SAVON, 3)],
        paiements: cash(7_500),
      }).expect(201);
      sale = (res.body as Envelope<Sale>).data;

      expect(sale).toMatchObject({
        numero: 'W-000001',
        statut: 'VALIDEE',
        vendeur: 'Aminata',
        client: null,
        sousTotal: 7_500,
        remise: 0,
        total: 7_500,
        montantRegle: 7_500,
        monnaieRendue: 0,
        resteDu: 0,
        paiements: [{ moyen: 'ESPECES', montant: 7_500, reference: null }],
      });
      expect(sale.lignes[0]).toMatchObject({
        productId: SAVON,
        nom: 'Savon Lux',
        libelle: 'pièce',
        quantiteSaisie: 3,
        quantite: 3,
        prixUnitaire: 2_500,
        totalLigne: 7_500,
      });
      expect(await stockOf(SAVON)).toBe(31);
    });

    it('un mouvement VENTE par ligne, au coût de revient du moment, relié à la vente', async () => {
      const [movement] = await movements(SAVON);

      expect(movement).toMatchObject({
        type: 'VENTE',
        coutUnitaire: 1_000n,
        refType: 'sale',
        refId: sale.id,
      });
      expect(Number(movement?.quantite.toString())).toBe(-3);
      expect(Number(movement?.stockAvant.toString())).toBe(34);
      expect(Number(movement?.stockApres.toString())).toBe(31);
    });

    it('la ligne garde le coût de revient du moment (RG-05)', async () => {
      const item = await prisma.saleItem.findFirstOrThrow({
        where: { saleId: sale.id },
      });

      expect(item.coutUnitaire).toBe(1_000n);
      expect(item.prixUnitaireSaisi).toBe(2_500n);
    });

    it('un changement de prix après coup ne touche pas la vente passée (RG-05)', async () => {
      await prisma.product.update({
        where: { id: SAVON },
        data: { prixVente: 3_000n, coutRevient: 1_200n },
      });

      const res = await getSale(sale.id).expect(200);

      expect((res.body as Envelope<Sale>).data).toMatchObject({ total: 7_500 });
      expect((res.body as Envelope<Sale>).data.lignes[0]).toMatchObject({
        prixUnitaire: 2_500,
      });
      await prisma.product.update({
        where: { id: SAVON },
        data: { prixVente: 2_500n, coutRevient: 1_000n },
      });
    });

    it('la vente suivante reçoit le numéro suivant', async () => {
      const res = await sell({
        lignes: [piece(EAU, 2)],
        paiements: cash(2_000),
      }).expect(201);

      expect((res.body as Envelope<Sale>).data.numero).toBe('W-000002');
    });
  });

  describe('prix négocié (RG-26)', () => {
    const RIZ_SAC = '00000000-0000-4000-8000-00000000d0a1';
    const SANS_PRIX = '00000000-0000-4000-8000-00000000d0a2';
    const sac = (prixUnitaire: number) => [piece(RIZ_SAC, 1, { prixUnitaire })];

    beforeAll(async () => {
      for (const data of [
        {
          id: RIZ_SAC,
          nom: 'Riz 50 kg',
          prixVente: 350_000n,
          prixMin: 320_000n,
          prixMinGros: null,
        },
        { id: SANS_PRIX, nom: 'Marmite', prixVente: null, prixMin: null },
      ]) {
        await prisma.product.create({ data: { ...data, boutiqueId, unitId } });
      }
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { plafondRemisePct: 20 },
      });
    });

    afterAll(async () => {
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { plafondRemisePct: 0 },
      });
    });

    it('le vendeur vend à 330 000 : la vente garde 330 000 et le prix affiché de 350 000', async () => {
      const res = await sell({
        lignes: sac(330_000),
        paiements: cash(330_000),
      }).expect(201);
      expect((res.body as Envelope<Sale>).data.lignes[0]).toMatchObject({
        prixUnitaire: 330_000,
        prixIndicatif: 350_000,
        totalLigne: 330_000,
      });
    });

    it('le vendeur peut vendre pile au minimum', async () => {
      await sell({ lignes: sac(320_000), paiements: cash(320_000) }).expect(
        201,
      );
    });

    it('le vendeur est refusé à 310 000, et rien ne sort du stock', async () => {
      const before = await stockOf(RIZ_SAC);
      const res = await sell({
        lignes: sac(310_000),
        paiements: cash(310_000),
      }).expect(403);
      expect(code(res)).toBe('PRICE_BELOW_MIN');
      expect(await stockOf(RIZ_SAC)).toBe(before);
    });

    it('l’admin vend à 310 000', async () => {
      await sell(
        { lignes: sac(310_000), paiements: cash(310_000) },
        admin,
      ).expect(201);
    });

    it('la remise du vendeur ne contourne pas le minimum', async () => {
      const res = await sell({
        lignes: sac(320_000),
        remise: 32_000,
        paiements: cash(288_000),
      }).expect(403);
      expect(code(res)).toBe('DISCOUNT_BELOW_MIN');
    });

    it('la remise du vendeur passe tant qu’elle reste au-dessus du minimum', async () => {
      await sell({
        lignes: sac(350_000),
        remise: 30_000,
        paiements: cash(320_000),
      }).expect(201);
      await sell({
        lignes: sac(350_000),
        remise: 30_001,
        paiements: cash(319_999),
      }).expect(403);
    });

    it('ajouter un article sans minimum ne permet pas de brader le riz', async () => {
      const res = await sell({
        lignes: [
          ...sac(320_000),
          piece(SANS_PRIX, 1, { prixUnitaire: 320_000 }),
        ],
        remise: 32_000,
        paiements: cash(608_000),
      }).expect(403);
      expect(code(res)).toBe('DISCOUNT_BELOW_MIN');
    });

    it('un produit sans prix se vend au prix saisi, et pas sans prix', async () => {
      const refused = await sell({
        lignes: [piece(SANS_PRIX, 1)],
        paiements: cash(75_000),
      }).expect(422);
      expect(code(refused)).toBe('PRICE_REQUIRED');
      const res = await sell({
        lignes: [piece(SANS_PRIX, 1, { prixUnitaire: 75_000 })],
        paiements: cash(75_000),
      }).expect(201);
      expect((res.body as Envelope<Sale>).data.lignes[0]).toMatchObject({
        prixUnitaire: 75_000,
        prixIndicatif: null,
      });
    });

    it('en carton sans minimum propre, le minimum de la pièce × le contenu s’applique', async () => {
      const packagingId = '00000000-0000-4000-8000-00000000e0a1';
      await prisma.productPackaging.create({
        data: {
          id: packagingId,
          boutiqueId,
          productId: RIZ_SAC,
          nom: 'Palette',
          quantiteBase: 10,
        },
      });
      const palette = (prixUnitaire: number) => ({
        lignes: [piece(RIZ_SAC, 1, { packagingId, prixUnitaire })],
        paiements: cash(prixUnitaire),
      });
      await sell(palette(3_199_999)).expect(403);
      await sell(palette(3_200_000)).expect(201);
    });

    it('le rapport des prix pratiqués est réservé à l’admin et calcule la moyenne', async () => {
      const day = new Date().toISOString().slice(0, 10);
      const path = `/api/v1/reports/prices?from=${day}&to=${day}`;
      await request(server).get(path).set(auth(vendeur)).expect(403);
      const res = await request(server).get(path).set(auth(admin)).expect(200);
      const { lignes } = (
        res.body as Envelope<{
          lignes: {
            productId: string;
            libelle: string;
            quantite: number;
            prixMoyen: number;
            ecartMoyen: number | null;
          }[];
        }>
      ).data;
      const marmite = lignes.find((l) => l.productId === SANS_PRIX);
      expect(marmite).toMatchObject({ prixMoyen: 75_000, ecartMoyen: null });
      expect(
        lignes.find((l) => l.productId === RIZ_SAC && l.ecartMoyen === -40_000),
      ).toMatchObject({ quantite: 1, prixMoyen: 310_000 });
    });

    it('l’admin crée un produit sans prix de vente, lui met un minimum, puis le retire', async () => {
      const api = () => request(server);
      const created = await api()
        .post('/api/v1/products')
        .set(auth(admin))
        .send({ nom: 'Bassine', unitId })
        .expect(201);
      const { id } = (created.body as Envelope<{ id: string }>).data;
      expect((created.body as Envelope<object>).data).toMatchObject({
        prixVente: null,
        prixMin: null,
        prixMinGros: null,
      });
      const updated = await api()
        .patch(`/api/v1/products/${id}`)
        .set(auth(admin))
        .send({ prixMin: 40_000 })
        .expect(200);
      expect((updated.body as Envelope<object>).data).toMatchObject({
        prixVente: null,
        prixMin: 40_000,
        prixMinGros: null,
      });
      const cleared = await api()
        .patch(`/api/v1/products/${id}`)
        .set(auth(admin))
        .send({ prixMin: null })
        .expect(200);
      expect((cleared.body as Envelope<object>).data).toMatchObject({
        prixVente: null,
        prixMin: null,
        prixMinGros: null,
      });
    });
  });

  describe('conditionnements et quantités décimales', () => {
    it('2 cartons au prix de gros 58 000 : 116 000 GNF, 48 pièces sortent du stock', async () => {
      const before = await stockOf(SAVON);

      const res = await sell({
        lignes: [piece(SAVON, 2, { packagingId: CARTON })],
        paiements: cash(116_000),
      }).expect(201);
      const sale = (res.body as Envelope<Sale>).data;

      expect(sale.lignes[0]).toMatchObject({
        libelle: 'Carton de 24',
        quantiteSaisie: 2,
        quantite: 48,
        prixUnitaire: 58_000,
        totalLigne: 116_000,
      });
      expect(sale.total).toBe(116_000);
      expect(await stockOf(SAVON)).toBe(before - 48);
    });

    it('un conditionnement sans prix : contenu × prix de l’unité (1 pack de 6 = 15 000)', async () => {
      const res = await sell({
        lignes: [piece(SAVON, 1, { packagingId: PACK })],
        paiements: cash(15_000),
      }).expect(201);

      expect((res.body as Envelope<Sale>).data.lignes[0]).toMatchObject({
        libelle: 'Pack de 6',
        quantite: 6,
        prixUnitaire: 15_000,
      });
    });

    it('1,5 kg de riz à 12 000 : 18 000 GNF, stock 18,5', async () => {
      const res = await sell({
        lignes: [piece(RIZ, 1.5)],
        paiements: cash(18_000),
      }).expect(201);

      expect((res.body as Envelope<Sale>).data.lignes[0]).toMatchObject({
        quantite: 1.5,
        totalLigne: 18_000,
      });
      expect(await stockOf(RIZ)).toBe(18.5);
    });

    it('une pièce ou un carton refuse la décimale : DECIMAL_NOT_ALLOWED', async () => {
      const piece15 = await sell({
        lignes: [piece(SAVON, 1.5)],
        paiements: cash(1),
      }).expect(422);
      expect((piece15.body as ErrorBody).error).toMatchObject({
        code: 'DECIMAL_NOT_ALLOWED',
        details: { unit: 'pièce' },
      });
      const carton15 = await sell({
        lignes: [piece(SAVON, 1.5, { packagingId: CARTON })],
        paiements: cash(1),
      }).expect(422);
      expect(code(carton15)).toBe('DECIMAL_NOT_ALLOWED');
    });

    it('plusieurs lignes : le total est la somme, une ligne = un mouvement', async () => {
      const before = await movements(EAU);

      const res = await sell({
        lignes: [piece(SAVON, 1), piece(EAU, 4), piece(RIZ, 0.5)],
        paiements: cash(2_500 + 4_000 + 6_000),
      }).expect(201);

      expect((res.body as Envelope<Sale>).data.total).toBe(12_500);
      expect((await movements(EAU)).length).toBe(before.length + 1);
    });
  });

  describe('paiements, monnaie et crédit', () => {
    it('la monnaie : les billets donnés moins la part en espèces (RG-07)', async () => {
      const res = await sell({
        lignes: [piece(SAVON, 3)],
        paiements: cash(7_500),
        especesDonnees: 10_000,
      }).expect(201);

      expect((res.body as Envelope<Sale>).data).toMatchObject({
        montantRegle: 7_500,
        monnaieRendue: 2_500,
      });
    });

    it('paiement partagé : espèces et Orange Money', async () => {
      const res = await sell({
        lignes: [piece(SAVON, 3)],
        paiements: [
          { moyen: 'ESPECES', montant: 5_000 },
          { moyen: 'ORANGE_MONEY', montant: 2_500, reference: 'OM-123' },
        ],
      }).expect(201);

      expect((res.body as Envelope<Sale>).data).toMatchObject({
        montantRegle: 7_500,
        resteDu: 0,
      });
      expect((res.body as Envelope<Sale>).data.paiements).toEqual(
        expect.arrayContaining([
          { moyen: 'ESPECES', montant: 5_000, reference: null },
          { moyen: 'ORANGE_MONEY', montant: 2_500, reference: 'OM-123' },
        ]),
      );
    });

    it('les paiements ne dépassent jamais le total', async () => {
      const before = await stockOf(SAVON);

      await sell({ lignes: [piece(SAVON, 3)], paiements: cash(7_501) }).expect(
        422,
      );

      expect(await stockOf(SAVON)).toBe(before);
    });

    it('à crédit : un client est obligatoire, sinon rien n’est écrit', async () => {
      const before = await stockOf(SAVON);
      const sales = await prisma.sale.count({ where: { boutiqueId } });

      await sell({ lignes: [piece(SAVON, 3)], paiements: cash(2_500) }).expect(
        422,
      );
      await sell({ lignes: [piece(SAVON, 3)] }).expect(422);

      expect(await stockOf(SAVON)).toBe(before);
      expect(await prisma.sale.count({ where: { boutiqueId } })).toBe(sales);
    });

    it('avec un client, le reste dû est enregistré (RG-08)', async () => {
      const res = await sell({
        lignes: [piece(SAVON, 3)],
        paiements: cash(2_500),
        customerId: CLIENT,
      }).expect(201);

      expect((res.body as Envelope<Sale>).data).toMatchObject({
        client: { id: CLIENT, nom: 'Mariam Camara' },
        total: 7_500,
        montantRegle: 2_500,
        resteDu: 5_000,
      });
    });

    it('tout à crédit : aucun paiement, tout le total est dû', async () => {
      const res = await sell({
        lignes: [piece(EAU, 5)],
        customerId: CLIENT,
      }).expect(201);

      expect((res.body as Envelope<Sale>).data).toMatchObject({
        montantRegle: 0,
        resteDu: 5_000,
        paiements: [],
      });
    });

    it('un client désactivé ou d’une autre boutique est refusé', async () => {
      for (const customerId of [CLIENT_INACTIF, CLIENT_VOISIN]) {
        await sell({
          lignes: [piece(SAVON, 1)],
          paiements: cash(2_500),
          customerId,
        }).expect(400);
      }
    });
  });

  describe('la remise (RG-04)', () => {
    const withDiscount = (remise: number, token = vendeur) =>
      sell(
        { lignes: [piece(SAVON, 4)], remise, paiements: cash(10_000 - remise) },
        token,
      );

    it('plafond à 0 % par défaut : le vendeur ne peut faire aucune remise', async () => {
      const res = await withDiscount(1).expect(403);

      expect(code(res)).toBe('DISCOUNT_ABOVE_LIMIT');
      expect((res.body as ErrorBody).error.details).toEqual({ plafondPct: 0 });
    });

    it('avec un plafond de 10 % : jusqu’à 1 000 sur 10 000, pas 1 001', async () => {
      await prisma.boutique.update({
        where: { id: boutiqueId },
        data: { plafondRemisePct: 10 },
      });

      const ok = await withDiscount(1_000).expect(201);
      expect((ok.body as Envelope<Sale>).data).toMatchObject({
        sousTotal: 10_000,
        remise: 1_000,
        total: 9_000,
      });
      const refused = await withDiscount(1_001).expect(403);
      expect((refused.body as ErrorBody).error.details).toEqual({
        plafondPct: 10,
      });
    });

    it('l’admin peut dépasser le plafond, jamais le sous-total', async () => {
      await withDiscount(5_000, admin).expect(201);

      await sell({ lignes: [piece(SAVON, 4)], remise: 10_001 }, admin).expect(
        422,
      );
    });
  });

  describe('le stock peut devenir négatif (RG-12)', () => {
    it('vendre plus que le stock n’est jamais bloqué', async () => {
      const before = await stockOf(EAU);

      const res = await sell({
        lignes: [piece(EAU, before + 10)],
        paiements: cash((before + 10) * 1_000),
      }).expect(201);

      expect((res.body as Envelope<Sale>).data.statut).toBe('VALIDEE');
      expect(await stockOf(EAU)).toBe(-10);
    });
  });

  describe('rejouer une vente (synchronisation)', () => {
    const id = '00000000-0000-4000-8000-0000000aa001';

    it('la même vente envoyée deux fois n’existe qu’une fois', async () => {
      const body = { id, lignes: [piece(SAVON, 1)], paiements: cash(2_500) };
      const before = await stockOf(SAVON);

      const first = await sell(body).expect(201);
      const second = await sell(body).expect(201);

      expect((second.body as Envelope<Sale>).data.id).toBe(
        (first.body as Envelope<Sale>).data.id,
      );
      expect((second.body as Envelope<Sale>).data.numero).toBe(
        (first.body as Envelope<Sale>).data.numero,
      );
      expect(await stockOf(SAVON)).toBe(before - 1);
      expect(await prisma.sale.count({ where: { id } })).toBe(1);
    });

    it('cinq envois simultanés de la même vente : une seule vente, un seul mouvement', async () => {
      const raced = '00000000-0000-4000-8000-0000000aa002';
      const body = {
        id: raced,
        lignes: [piece(SAVON, 1)],
        paiements: cash(2_500),
      };
      const before = await stockOf(SAVON);

      const results = await Promise.all(
        Array.from({ length: 5 }, () => sell(body)),
      );

      expect(results.every((r) => r.status === 201)).toBe(true);
      expect(await prisma.sale.count({ where: { id: raced } })).toBe(1);
      expect(await stockOf(SAVON)).toBe(before - 1);
    });

    it('un numéro donné par un appareil hors ligne est gardé, avec l’heure réelle', async () => {
      const device = await prisma.device.create({
        data: { boutiqueId, code: 'A1', nom: 'Téléphone test' },
      });
      const login = await request(server)
        .post('/api/v1/auth/login')
        .send({
          identifiant: VENDEUR_ID,
          motDePasse: MOT_DE_PASSE,
          deviceId: device.id,
        })
        .expect(200);
      const token = (login.body as Envelope<{ accessToken: string }>).data
        .accessToken;
      const res = await sell(
        {
          numero: 'A1-000042',
          occurredAt: '2026-12-01T18:30:00.000Z',
          lignes: [piece(SAVON, 1)],
          paiements: cash(2_500),
        },
        token,
      ).expect(201);

      expect((res.body as Envelope<Sale>).data.numero).toBe('A1-000042');
      const row = await prisma.sale.findFirstOrThrow({
        where: { numero: 'A1-000042' },
      });
      expect(row.occurredAt.toISOString()).toBe('2026-12-01T18:30:00.000Z');
    });

    it('sans appareil dans la session, le numéro proposé est ignoré : le serveur numérote', async () => {
      const res = await sell({
        numero: 'A9-000001',
        lignes: [piece(SAVON, 1)],
        paiements: cash(2_500),
      }).expect(201);
      expect((res.body as Envelope<Sale>).data.numero).toMatch(/^W-\d{6}$/);
    });

    it('refuse un numéro mal formé', async () => {
      await sell({
        numero: 'pas-un-numero',
        lignes: [piece(SAVON, 1)],
        paiements: cash(2_500),
      }).expect(400);
    });
  });

  describe('dix ventes simultanées', () => {
    it('dix numéros différents, et le stock baisse de la somme exacte', async () => {
      const before = await stockOf(SAVON);
      const numbersBefore = await prisma.sale.count({
        where: { boutiqueId, numero: { startsWith: 'W-' } },
      });

      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          sell({ lignes: [piece(SAVON, 1)], paiements: cash(2_500) }),
        ),
      );

      expect(results.every((r) => r.status === 201)).toBe(true);
      const numbers = results.map(
        (r) => (r.body as Envelope<Sale>).data.numero,
      );
      expect(new Set(numbers).size).toBe(10);
      expect(await stockOf(SAVON)).toBe(before - 10);
      expect(
        await prisma.sale.count({
          where: { boutiqueId, numero: { startsWith: 'W-' } },
        }),
      ).toBe(numbersBefore + 10);
    });
  });

  describe('refus qui n’écrivent rien', () => {
    it('produit désactivé, d’une autre boutique, conditionnement étranger : 400', async () => {
      const sales = await prisma.sale.count({ where: { boutiqueId } });

      await sell({ lignes: [piece(ANCIEN, 1)], paiements: cash(500) }).expect(
        400,
      );
      await sell({ lignes: [piece(VOISIN, 1)], paiements: cash(1) }).expect(
        400,
      );
      await sell({
        lignes: [piece(RIZ, 1, { packagingId: CARTON })],
        paiements: cash(1),
      }).expect(400);

      expect(await prisma.sale.count({ where: { boutiqueId } })).toBe(sales);
    });

    it('une ligne refusée annule toute la vente : la bonne ligne ne sort pas du stock', async () => {
      const before = await stockOf(EAU);

      await sell({
        lignes: [piece(EAU, 1), piece(ANCIEN, 1)],
        paiements: cash(1_500),
      }).expect(400);

      expect(await stockOf(EAU)).toBe(before);
    });

    it('refuse une demande mal formée : 400', async () => {
      for (const bad of [
        {},
        { lignes: [] },
        { lignes: [piece(SAVON, 0)] },
        { lignes: [piece(SAVON, -1)] },
        { lignes: [piece(SAVON, 1.2345)] },
        { lignes: [piece('pas-un-uuid', 1)] },
        { lignes: [piece(SAVON, 1)], remise: -5 },
        {
          lignes: [piece(SAVON, 1)],
          paiements: [{ moyen: 'CHEQUE', montant: 100 }],
        },
        {
          lignes: [piece(SAVON, 1)],
          paiements: [{ moyen: 'ESPECES', montant: 0 }],
        },
        { lignes: [piece(SAVON, 1)], total: 1 },
      ]) {
        await sell(bad).expect(400);
      }
    });
  });

  describe('lire une vente', () => {
    it('le vendeur ne voit que ses ventes ; l’admin les voit toutes', async () => {
      const mine = (
        (
          await sell({
            lignes: [piece(EAU, 1)],
            paiements: cash(1_000),
          }).expect(201)
        ).body as Envelope<Sale>
      ).data;

      await getSale(mine.id, vendeur).expect(200);
      await getSale(mine.id, vendeur2).expect(403);
      await getSale(mine.id, admin).expect(200);
    });

    it('par le numéro du reçu (QR code) : mêmes droits que par identifiant', async () => {
      const mine = (
        (
          await sell({
            lignes: [piece(EAU, 1)],
            paiements: cash(1_000),
          }).expect(201)
        ).body as Envelope<Sale>
      ).data;
      const byNumber = (numero: string, token: string) =>
        request(server)
          .get(`/api/v1/sales/by-number/${numero}`)
          .set(auth(token));

      const res = await byNumber(mine.numero, vendeur).expect(200);
      expect((res.body as Envelope<Sale>).data.id).toBe(mine.id);
      await byNumber(mine.numero, vendeur2).expect(403);
      await byNumber(mine.numero, admin).expect(200);
      await byNumber('W-999999', admin).expect(404);
    });

    it('une vente inconnue : 404 ; mal écrite : 400', async () => {
      await getSale('00000000-0000-4000-8000-0000000fffff').expect(404);
      await getSale('pas-un-uuid').expect(400);
    });

    it('les coûts de revient ne sont jamais exposés à un vendeur', async () => {
      const res = await sell({
        lignes: [piece(EAU, 1)],
        paiements: cash(1_000),
      }).expect(201);

      expect(JSON.stringify(res.body)).not.toContain('cout');
    });
  });
});
