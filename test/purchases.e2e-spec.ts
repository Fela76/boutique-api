/**
 * S-07 : les achats de bout en bout, sur une vraie base PostgreSQL. Jamais sur Neon
 * ni sur la base de développement : la base est vidée au démarrage.
 *
 *   docker compose -f docker-compose.dev.yml up -d
 *   npx prisma migrate deploy && npm run test:e2e
 */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/validation/validation-error';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total: number };
}

interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}

interface Purchase {
  id: string;
  numero: string;
  date: string;
  fournisseur: { id: string; nom: string } | null;
  fournisseurLibre: string | null;
  totalMarchandise: number;
  paye: number;
  resteDu: number;
  statutPaiement: string;
  statutReception: string;
  produits: number;
  notes: string | null;
  creePar: string;
  lignes: {
    productId: string;
    nom: string;
    unite: string;
    conditionnement: string | null;
    nbConditionnements: number;
    quantiteBaseParCond: number;
    quantite: number;
    quantiteRecue: number;
    coutTotal: number;
    coutUnitaire: number;
  }[];
  paiements: { montant: number; moyen: string }[];
}

describe('Achats (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let autreBoutiqueId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const kgId = '00000000-0000-4000-8000-0000000000a2';
  const SAVON = '00000000-0000-4000-8000-00000000d001';
  const RIZ = '00000000-0000-4000-8000-00000000d002';
  const ANCIEN = '00000000-0000-4000-8000-00000000d003';
  const VOISIN = '00000000-0000-4000-8000-00000000d004';
  const CARTON = '00000000-0000-4000-8000-00000000e001';
  const PACK_INACTIF = '00000000-0000-4000-8000-00000000e002';
  const DIALLO = '00000000-0000-4000-8000-00000000f001';
  const BAH = '00000000-0000-4000-8000-00000000f002';
  const FOURNISSEUR_VOISIN = '00000000-0000-4000-8000-00000000f003';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1/purchases${path}`).set(auth(token));
  const post = (body: object, token = admin) =>
    request(server).post('/api/v1/purchases').set(auth(token)).send(body);
  const list = async (query = ''): Promise<Envelope<Purchase[]>> =>
    (await get(query).expect(200)).body as Envelope<Purchase[]>;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;

  const cartons = (overrides: object = {}) => ({
    productId: SAVON,
    packagingId: CARTON,
    nbConditionnements: 10,
    coutConditionnement: 252_000,
    ...overrides,
  });

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    prisma = app.get(PrismaService);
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
    const autreUnit = '00000000-0000-4000-8000-0000000000b1';
    await prisma.unit.createMany({
      data: [
        { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
        { id: autreUnit, boutiqueId: autre.id, code: 'PIECE', nom: 'pièce' },
      ],
    });
    for (const [pid, nom, unit, actif] of [
      [SAVON, 'Savon Lux', unitId, true],
      [RIZ, 'Riz en vrac', kgId, true],
      [ANCIEN, 'Ancien produit', unitId, false],
    ] as const) {
      await prisma.product.create({
        data: {
          id: pid,
          boutiqueId,
          unitId: unit,
          nom,
          prixVente: 2000n,
          actif,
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
        },
        {
          id: PACK_INACTIF,
          boutiqueId,
          productId: SAVON,
          nom: 'Vieux pack',
          quantiteBase: 6,
          actif: false,
        },
      ],
    });
    await prisma.supplier.createMany({
      data: [
        { id: DIALLO, boutiqueId, nom: 'Grossiste Diallo' },
        { id: BAH, boutiqueId, nom: 'Bah Distribution', actif: false },
        {
          id: FOURNISSEUR_VOISIN,
          boutiqueId: autre.id,
          nom: 'Fournisseur voisin',
        },
      ],
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session, puis purchases.manage : le vendeur n’y a pas droit', async () => {
    await request(server).get('/api/v1/purchases').expect(401);
    await get('', vendeur).expect(403);
    await post({ lignes: [cartons()] }, vendeur).expect(403);
  });

  describe('POST /purchases', () => {
    let first = '';

    it('10 cartons de 24 à 252 000 : 240 pièces à 10 500, total 2 520 000, numéro ACH-0001', async () => {
      const res = await post({
        date: '2026-12-01',
        supplierId: DIALLO,
        notes: '  Livraison de décembre ',
        lignes: [cartons()],
      }).expect(201);
      const body = (res.body as Envelope<Purchase>).data;

      expect(body).toMatchObject({
        numero: 'ACH-0001',
        date: '2026-12-01',
        fournisseur: { id: DIALLO, nom: 'Grossiste Diallo' },
        fournisseurLibre: null,
        notes: 'Livraison de décembre',
        totalMarchandise: 2_520_000,
        paye: 0,
        resteDu: 2_520_000,
        statutPaiement: 'NON_PAYE',
        statutReception: 'EN_ATTENTE',
        creePar: 'Admin',
        produits: 1,
        paiements: [],
      });
      expect(body.lignes[0]).toMatchObject({
        productId: SAVON,
        nom: 'Savon Lux',
        unite: 'pièce',
        conditionnement: 'Carton',
        nbConditionnements: 10,
        quantiteBaseParCond: 24,
        quantite: 240,
        quantiteRecue: 0,
        coutTotal: 2_520_000,
        coutUnitaire: 10_500,
      });
      first = body.id;
    });

    it('ne touche pas au stock : il n’augmente qu’à la réception (RG-14)', async () => {
      expect(
        await prisma.productStock.count({ where: { productId: SAVON } }),
      ).toBe(0);
      expect(await prisma.stockMovement.count({ where: { boutiqueId } })).toBe(
        0,
      );
    });

    it('la date par défaut est aujourd’hui ; les numéros se suivent', async () => {
      const res = await post({
        lignes: [cartons({ nbConditionnements: 1 })],
      }).expect(201);
      const body = (res.body as Envelope<Purchase>).data;

      expect(body.numero).toBe('ACH-0002');
      expect(body.date).toBe(new Date().toISOString().slice(0, 10));
    });

    it('un paiement initial réduit le reste dû ; payer tout solde l’achat', async () => {
      const partial = await post({
        supplierId: DIALLO,
        lignes: [cartons()],
        paiement: { montant: 500_000, moyen: 'ORANGE_MONEY' },
      }).expect(201);
      const body = (partial.body as Envelope<Purchase>).data;
      expect(body).toMatchObject({
        paye: 500_000,
        resteDu: 2_020_000,
        statutPaiement: 'PARTIEL',
        paiements: [{ montant: 500_000, moyen: 'ORANGE_MONEY' }],
      });

      const full = await post({
        lignes: [cartons({ nbConditionnements: 1 })],
        paiement: { montant: 252_000, moyen: 'ESPECES' },
      }).expect(201);
      expect((full.body as Envelope<Purchase>).data).toMatchObject({
        paye: 252_000,
        resteDu: 0,
        statutPaiement: 'PAYE',
      });
    });

    it('le paiement rattaché au fournisseur compte pour sa dette', async () => {
      const payment = await prisma.supplierPayment.findFirstOrThrow({
        where: { montant: 500_000n },
      });

      expect(payment.supplierId).toBe(DIALLO);
      expect(payment.userId).toBeDefined();
    });

    it('un paiement plus grand que le total est refusé avec le total', async () => {
      const res = await post({
        lignes: [cartons({ nbConditionnements: 1 })],
        paiement: { montant: 252_001, moyen: 'ESPECES' },
      }).expect(422);

      expect(code(res)).toBe('PAYMENT_EXCEEDS_DEBT');
      expect((res.body as ErrorBody).error.details).toEqual({
        resteDu: 252_000,
      });
    });

    it('un achat refusé n’écrit rien : pas de numéro perdu', async () => {
      const before = await prisma.purchase.count({ where: { boutiqueId } });

      await post({ lignes: [cartons({ productId: VOISIN })] }).expect(400);

      expect(await prisma.purchase.count({ where: { boutiqueId } })).toBe(
        before,
      );
    });

    it('sans fournisseur : fiche, nom libre ou rien, toujours accepté (RG-23)', async () => {
      const libre = await post({
        fournisseurLibre: ' Marché de Madina ',
        lignes: [cartons({ nbConditionnements: 2 })],
      }).expect(201);
      expect((libre.body as Envelope<Purchase>).data).toMatchObject({
        fournisseur: null,
        fournisseurLibre: 'Marché de Madina',
        statutPaiement: 'NON_PAYE',
      });

      const rien = await post({
        lignes: [cartons({ nbConditionnements: 2 })],
      }).expect(201);
      expect((rien.body as Envelope<Purchase>).data).toMatchObject({
        fournisseur: null,
        fournisseurLibre: null,
      });
    });

    it('une fiche prime sur le nom libre', async () => {
      const res = await post({
        supplierId: DIALLO,
        fournisseurLibre: 'Autre nom',
        lignes: [cartons({ nbConditionnements: 1 })],
      }).expect(201);

      expect((res.body as Envelope<Purchase>).data).toMatchObject({
        fournisseur: { nom: 'Grossiste Diallo' },
        fournisseurLibre: null,
      });
    });

    it('à l’unité de base, une unité décimale accepte 42,5 kg', async () => {
      const res = await post({
        lignes: [
          {
            productId: RIZ,
            nbConditionnements: 42.5,
            coutConditionnement: 7_600,
          },
        ],
      }).expect(201);
      const line = (res.body as Envelope<Purchase>).data.lignes[0];

      expect(line).toMatchObject({
        conditionnement: null,
        quantiteBaseParCond: 1,
        quantite: 42.5,
        coutTotal: 323_000,
        coutUnitaire: 7_600,
      });
    });

    it('une unité entière ou un conditionnement refuse une décimale : DECIMAL_NOT_ALLOWED', async () => {
      const carton = await post({
        lignes: [cartons({ nbConditionnements: 2.5 })],
      }).expect(422);
      expect(code(carton)).toBe('DECIMAL_NOT_ALLOWED');

      const piece = await post({
        lignes: [
          {
            productId: SAVON,
            nbConditionnements: 1.5,
            coutConditionnement: 1_000,
          },
        ],
      }).expect(422);
      expect((piece.body as ErrorBody).error).toMatchObject({
        code: 'DECIMAL_NOT_ALLOWED',
        details: { unit: 'pièce' },
      });
    });

    it('refuse un fournisseur désactivé ou d’une autre boutique, un produit désactivé ou étranger, un conditionnement inactif', async () => {
      for (const bad of [
        { supplierId: BAH, lignes: [cartons()] },
        { supplierId: FOURNISSEUR_VOISIN, lignes: [cartons()] },
        { lignes: [cartons({ productId: ANCIEN })] },
        { lignes: [cartons({ productId: VOISIN })] },
        { lignes: [cartons({ packagingId: PACK_INACTIF })] },
        { lignes: [cartons({ productId: RIZ })] },
      ]) {
        await post(bad).expect(400);
      }
    });

    it('refuse une demande mal formée : 400', async () => {
      for (const bad of [
        {},
        { lignes: [] },
        { lignes: [cartons({ nbConditionnements: 0 })] },
        { lignes: [cartons({ nbConditionnements: -1 })] },
        { lignes: [cartons({ coutConditionnement: -5 })] },
        { lignes: [cartons({ coutConditionnement: 10.5 })] },
        { lignes: [cartons({ productId: 'pas-un-uuid' })] },
        { date: 'hier', lignes: [cartons()] },
        { lignes: [cartons()], paiement: { montant: 0, moyen: 'ESPECES' } },
        { lignes: [cartons()], paiement: { montant: 100, moyen: 'CHEQUE' } },
        { lignes: [cartons()], total: 5 },
      ]) {
        await post(bad).expect(400);
      }
    });

    it('deux achats simultanés reçoivent deux numéros différents', async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          post({ lignes: [cartons({ nbConditionnements: 1 })] }),
        ),
      );

      expect(results.every((r) => r.status === 201)).toBe(true);
      const numbers = results.map(
        (r) => (r.body as Envelope<Purchase>).data.numero,
      );
      expect(new Set(numbers).size).toBe(6);
    });

    it('GET /purchases/:id relit l’achat avec ses lignes', async () => {
      const res = await get(`/${first}`).expect(200);

      expect((res.body as Envelope<Purchase>).data).toMatchObject({
        id: first,
        numero: 'ACH-0001',
        lignes: [{ nom: 'Savon Lux', quantite: 240 }],
      });
    });

    it('un achat inconnu ou d’une autre boutique : 404 ; mal écrit : 400', async () => {
      const autreAchat = '00000000-0000-4000-8000-0000000a0001';
      await prisma.purchase.create({
        data: {
          id: autreAchat,
          boutiqueId: autreBoutiqueId,
          numero: 'ACH-0001',
          date: new Date(),
          totalMarchandise: 1n,
          userId: (
            await prisma.user.findFirstOrThrow({ where: { boutiqueId } })
          ).id,
          occurredAt: new Date(),
        },
      });

      await get(`/${autreAchat}`).expect(404);
      await get('/00000000-0000-4000-8000-0000000fffff').expect(404);
      await get('/pas-un-uuid').expect(400);
    });
  });

  describe('GET /purchases', () => {
    it('liste du plus récent au plus ancien, sans les achats d’une autre boutique', async () => {
      const body = await list('?limit=100');

      const dates = body.data.map((p) => p.date);
      expect(dates).toEqual([...dates].sort().reverse());
      expect(body.data.every((p) => p.numero.startsWith('ACH-'))).toBe(true);
      expect(body.meta?.total).toBe(body.data.length);
      expect(body.data.map((p) => p.numero)).toContain('ACH-0001');
    });

    it('filtre par fournisseur', async () => {
      const body = await list(`?supplierId=${DIALLO}&limit=100`);

      expect(body.data.length).toBeGreaterThan(0);
      expect(body.data.every((p) => p.fournisseur?.id === DIALLO)).toBe(true);
    });

    it('filtre par état de paiement', async () => {
      const paid = await list('?statutPaiement=PAYE&limit=100');
      const partial = await list('?statutPaiement=PARTIEL&limit=100');
      const unpaid = await list('?statutPaiement=NON_PAYE&limit=100');

      expect(paid.data.every((p) => p.statutPaiement === 'PAYE')).toBe(true);
      expect(partial.data.map((p) => p.resteDu)).toEqual([2_020_000]);
      expect(
        unpaid.data.every((p) => p.paye === 0 && p.totalMarchandise > 0),
      ).toBe(true);
      expect(paid.data.length + partial.data.length + unpaid.data.length).toBe(
        (await list('?limit=100')).data.length,
      );
    });

    it('filtre par état de réception : tout est encore en attente', async () => {
      expect(
        (await list('?statutReception=EN_ATTENTE&limit=100')).data.length,
      ).toBe((await list('?limit=100')).data.length);
      expect((await list('?statutReception=RECU')).data).toEqual([]);
    });

    it('filtre par période (dates incluses)', async () => {
      const day = await list('?from=2026-12-01&to=2026-12-01');

      expect(day.data.map((p) => p.numero)).toEqual(['ACH-0001']);
      // Une période à l'envers est une erreur de saisie (règle « du » ≤ « au »), plus une liste vide.
      await get('?from=2026-12-02&to=2026-12-01').expect(400);
    });

    it('cherche par numéro, fournisseur, nom libre et produit acheté', async () => {
      const names = async (q: string) =>
        (await list(`?search=${encodeURIComponent(q)}&limit=100`)).data;

      expect((await names('ACH-0001')).map((p) => p.numero)).toEqual([
        'ACH-0001',
      ]);
      expect((await names('diallo')).length).toBeGreaterThan(0);
      expect(
        (await names('madina')).every(
          (p) => p.fournisseurLibre === 'Marché de Madina',
        ),
      ).toBe(true);
      expect((await names('riz')).length).toBe(1);
      expect(await names('%')).toEqual([]);
    });

    it('pagine sans doublon', async () => {
      const first = await list('?limit=3&page=1');
      const second = await list('?limit=3&page=2');

      expect(first.data).toHaveLength(3);
      expect(
        new Set([...first.data, ...second.data].map((p) => p.id)).size,
      ).toBe(first.data.length + second.data.length);
    });

    it('refuse un état, une date ou un fournisseur mal écrits : 400', async () => {
      await get('?statutPaiement=BIZARRE').expect(400);
      await get('?statutReception=BIZARRE').expect(400);
      await get('?from=hier').expect(400);
      await get('?supplierId=pas-un-uuid').expect(400);
    });
  });

  describe('lien avec les fournisseurs (S-06)', () => {
    it('la dette du fournisseur = achats − paiements', async () => {
      const res = await request(server)
        .get(`/api/v1/suppliers/${DIALLO}`)
        .set(auth(admin))
        .expect(200);
      const supplier = (res.body as Envelope<{ dette: number; achats: number }>)
        .data;

      const purchases = (await list(`?supplierId=${DIALLO}&limit=100`)).data;
      const owed = purchases.reduce((sum, p) => sum + p.resteDu, 0);
      expect(supplier.achats).toBe(purchases.length);
      expect(supplier.dette).toBe(owed);
    });
  });

  describe('PUT /purchases/:id (corriger un achat pas encore reçu)', () => {
    const put = (id: string, body: object, token = admin) =>
      request(server)
        .put(`/api/v1/purchases/${id}`)
        .set(auth(token))
        .send(body);

    it('remplace les lignes, le total et le fournisseur', async () => {
      const created = await post({ lignes: [cartons()] }).expect(201);
      const id = (created.body as Envelope<Purchase>).data.id;

      const res = await put(id, {
        supplierId: DIALLO,
        notes: 'corrigé',
        lignes: [cartons({ nbConditionnements: 3 })],
      }).expect(200);

      expect((res.body as Envelope<Purchase>).data).toMatchObject({
        id,
        totalMarchandise: 756_000,
        fournisseur: { id: DIALLO },
        notes: 'corrigé',
        lignes: [{ nom: 'Savon Lux', quantite: 72 }],
      });
      expect(
        await prisma.purchaseItem.count({ where: { purchaseId: id } }),
      ).toBe(1);
    });

    it('un achat déjà reçu ne se modifie plus : PURCHASE_NOT_EDITABLE', async () => {
      const created = await post({
        lignes: [cartons()],
        reception: {},
      }).expect(201);
      const id = (created.body as Envelope<Purchase>).data.id;

      const res = await put(id, {
        lignes: [cartons({ nbConditionnements: 1 })],
      });

      expect(res.status).toBe(409);
      expect(code(res)).toBe('PURCHASE_NOT_EDITABLE');
    });

    it('un total sous ce qui est déjà payé est refusé', async () => {
      const created = await post({
        lignes: [cartons()],
        paiement: { montant: 2_000_000, moyen: 'ESPECES' },
      }).expect(201);
      const id = (created.body as Envelope<Purchase>).data.id;

      const res = await put(id, {
        lignes: [cartons({ nbConditionnements: 1 })],
      });

      expect(res.status).toBe(409);
      expect(code(res)).toBe('PURCHASE_NOT_EDITABLE');
    });

    it('le vendeur n’y a pas droit ; un inconnu : 404', async () => {
      await put(
        '00000000-0000-4000-8000-0000000fffff',
        { lignes: [cartons()] },
        vendeur,
      ).expect(403);
      await put('00000000-0000-4000-8000-0000000fffff', {
        lignes: [cartons()],
      }).expect(404);
    });
  });

  describe('DELETE /purchases/:id (administrateur)', () => {
    const del = (id: string, token = admin) =>
      request(server).delete(`/api/v1/purchases/${id}`).set(auth(token));

    it('supprime un achat sans réception ni paiement, pas les autres', async () => {
      const free = (
        (await post({ lignes: [cartons()] }).expect(201))
          .body as Envelope<Purchase>
      ).data.id;
      const paid = (
        (
          await post({
            lignes: [cartons()],
            paiement: { montant: 1000, moyen: 'ESPECES' },
          }).expect(201)
        ).body as Envelope<Purchase>
      ).data.id;

      await del(free, vendeur).expect(403);
      await del(free).expect(204);
      await get(`/${free}`).expect(404);
      expect(
        await prisma.purchaseItem.count({ where: { purchaseId: free } }),
      ).toBe(0);

      const res = await del(paid);
      expect(res.status).toBe(409);
      expect(code(res)).toBe('CANNOT_DELETE_HAS_HISTORY');
      await get(`/${paid}`).expect(200);
    });
  });
});
