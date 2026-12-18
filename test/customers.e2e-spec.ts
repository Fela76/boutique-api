/**
 * V-04 : clients, dettes et remboursements de bout en bout, sur une vraie base
 * PostgreSQL. Il touche à l'argent : la dette et le plafond de remboursement
 * doivent être exacts. Jamais sur Neon : la base est vidée au démarrage.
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
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total: number };
}
interface Customer {
  id: string;
  nom: string;
  telephone: string | null;
  actif: boolean;
  dette: number;
  ventes: number;
  doublon: { id: string; nom: string } | null;
  ventesRecentes?: { numero: string; statut: string; resteDu: number }[];
  paiements?: { id: string; montant: number; moyen: string }[];
}
interface PaymentResult {
  client: Customer;
  paiement: { id: string; montant: number };
}
interface ErrorBody {
  error: { code?: string; details?: Record<string, unknown> };
}

describe('Clients et dettes (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let userId = '';
  const PRODUIT = '00000000-0000-4000-8000-00000000d001';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = (path: string, body: object, token = admin) =>
    request(server).post(`/api/v1${path}`).set(auth(token)).send(body);
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const code = (res: { body: unknown }) => (res.body as ErrorBody).error.code;

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return data<{ accessToken: string }>(res).accessToken;
  }

  /** Une vente à crédit de `total` GNF dont `regle` payés : `total - regle` restent dus. */
  async function creditSale(customerId: string, total: number, regle: number) {
    await prisma.product.update({
      where: { id: PRODUIT },
      data: { prixVente: BigInt(total) },
    });
    const res = await post(
      '/sales',
      {
        customerId,
        lignes: [{ productId: PRODUIT, quantiteSaisie: 1 }],
        paiements: regle > 0 ? [{ moyen: 'ESPECES', montant: regle }] : [],
      },
      vendeur,
    ).expect(201);
    return data<{ id: string }>(res).id;
  }

  const newCustomer = async (nom: string, extra: object = {}) =>
    data<Customer>(await post('/customers', { nom, ...extra }).expect(201));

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
    userId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: '622000111' },
      })
    ).id;
    expect(userId).not.toBe('');
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.create({
      data: {
        id: PRODUIT,
        boutiqueId,
        unitId: UNITE,
        nom: 'Sac',
        prixVente: 1n,
      },
    });
    admin = await login('622000111');
    vendeur = await login('622000222');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    await request(server).get('/api/v1/customers').expect(401);
  });

  describe('créer un client (CLI-01)', () => {
    it('le vendeur crée un client, sans dette ; il ne peut pas lister', async () => {
      const res = await post(
        '/customers',
        { nom: '  Mariam Camara ', telephone: '622 11 22 33' },
        vendeur,
      ).expect(201);

      expect(data<Customer>(res)).toMatchObject({
        nom: 'Mariam Camara',
        telephone: '622 11 22 33',
        actif: true,
        dette: 0,
        ventes: 0,
        doublon: null,
      });
      await get('/customers', vendeur).expect(403);
      await get('/customers/summary', vendeur).expect(403);
    });

    it('un même téléphone est signalé (doublon) mais le client est créé', async () => {
      const res = await post('/customers', {
        nom: 'Mariam bis',
        telephone: '+224622112233',
      }).expect(201);

      expect(data<Customer>(res).doublon).toMatchObject({
        nom: 'Mariam Camara',
      });
    });

    it('rejouer la création avec le même id ne duplique pas le client', async () => {
      const id = '00000000-0000-4000-8000-0000000cc001';
      const first = await post(
        '/customers',
        { id, nom: 'Hors ligne' },
        vendeur,
      ).expect(201);
      const second = await post(
        '/customers',
        { id, nom: 'Hors ligne' },
        vendeur,
      ).expect(201);

      expect(data<Customer>(second).id).toBe(data<Customer>(first).id);
      expect(await prisma.customer.count({ where: { id } })).toBe(1);
    });

    it('cinq envois simultanés du même client : un seul', async () => {
      const id = '00000000-0000-4000-8000-0000000cc002';
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          post('/customers', { id, nom: 'Course' }, vendeur),
        ),
      );

      expect(results.every((r) => r.status === 201)).toBe(true);
      expect(await prisma.customer.count({ where: { id } })).toBe(1);
    });

    it('refuse un nom trop court ou un champ inconnu : 400', async () => {
      await post('/customers', { nom: 'A' }).expect(400);
      await post('/customers', { nom: 'Bien', dette: 5 }).expect(400);
    });
  });

  describe('la dette et le remboursement (CLI-02, CLI-03, RG-19)', () => {
    let client: Customer;

    beforeAll(async () => {
      client = await newCustomer('Débiteur Test');
    });

    it('la dette = restes dus des ventes validées', async () => {
      await creditSale(client.id, 10_000, 4_000);
      await creditSale(client.id, 8_000, 0);

      const res = await get(`/customers/${client.id}`).expect(200);

      expect(data<Customer>(res)).toMatchObject({ dette: 14_000, ventes: 2 });
      expect(data<Customer>(res).ventesRecentes).toHaveLength(2);
    });

    it('un remboursement baisse la dette et apparaît dans la fiche', async () => {
      const res = await post(`/customers/${client.id}/payments`, {
        montant: 5_000,
        moyen: 'ORANGE_MONEY',
        reference: 'OM-77',
      }).expect(201);

      expect(data<PaymentResult>(res).client.dette).toBe(9_000);
      const detail = data<Customer>(await get(`/customers/${client.id}`));
      expect(detail.paiements?.[0]).toMatchObject({
        montant: 5_000,
        moyen: 'ORANGE_MONEY',
      });
    });

    it("le remboursement se voit sur la vente : il solde la plus ancienne d'abord", async () => {
      const sales = await prisma.sale.findMany({
        where: { customerId: client.id },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
      const first = data<{
        resteDu: number;
        rembourse: number;
        resteActuel: number;
        remboursements: { montant: number; moyen: string }[];
      }>(await get(`/sales/${sales[0]?.id ?? ''}`).expect(200));
      const second = data<{ rembourse: number; resteActuel: number }>(
        await get(`/sales/${sales[1]?.id ?? ''}`).expect(200),
      );

      expect(first).toMatchObject({
        resteDu: 6_000,
        rembourse: 5_000,
        resteActuel: 1_000,
      });
      expect(first.remboursements).toEqual([
        expect.objectContaining({ montant: 5_000, moyen: 'ORANGE_MONEY' }),
      ]);
      expect(second).toMatchObject({ rembourse: 0, resteActuel: 8_000 });
    });

    it('jamais plus que la dette : PAYMENT_EXCEEDS_DEBT avec le reste dû exact (RG-19)', async () => {
      const res = await post(`/customers/${client.id}/payments`, {
        montant: 9_001,
        moyen: 'ESPECES',
      }).expect(422);

      expect(code(res)).toBe('PAYMENT_EXCEEDS_DEBT');
      expect((res.body as ErrorBody).error.details).toEqual({ resteDu: 9_000 });
      expect(data<Customer>(await get(`/customers/${client.id}`)).dette).toBe(
        9_000,
      );
    });

    it('rejouer le même remboursement (id) ne le compte pas deux fois', async () => {
      const id = '00000000-0000-4000-8000-0000000aa010';
      const body = { id, montant: 1_000, moyen: 'ESPECES' };

      await post(`/customers/${client.id}/payments`, body).expect(201);
      const again = await post(`/customers/${client.id}/payments`, body).expect(
        201,
      );

      expect(data<PaymentResult>(again).client.dette).toBe(8_000);
      expect(await prisma.customerPayment.count({ where: { id } })).toBe(1);
    });

    it('trois remboursements simultanés de 4 000 sur 8 000 : au plus deux passent', async () => {
      const results = await Promise.all(
        Array.from({ length: 3 }, () =>
          post(`/customers/${client.id}/payments`, {
            montant: 4_000,
            moyen: 'ESPECES',
          }),
        ),
      );

      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      expect(results.filter((r) => r.status === 422)).toHaveLength(1);
      expect(data<Customer>(await get(`/customers/${client.id}`)).dette).toBe(
        0,
      );
    });

    it('une dette soldée : tout remboursement est refusé', async () => {
      const res = await post(`/customers/${client.id}/payments`, {
        montant: 1,
        moyen: 'ESPECES',
      }).expect(422);

      expect((res.body as ErrorBody).error.details).toEqual({ resteDu: 0 });
    });

    it('le vendeur ne peut pas rembourser une dette : 403', async () => {
      await post(
        `/customers/${client.id}/payments`,
        { montant: 1, moyen: 'ESPECES' },
        vendeur,
      ).expect(403);
    });

    it('client inconnu : 404 ; montant invalide : 400', async () => {
      await post('/customers/00000000-0000-4000-8000-0000000fffff/payments', {
        montant: 1,
        moyen: 'ESPECES',
      }).expect(404);
      await post(`/customers/${client.id}/payments`, {
        montant: 0,
        moyen: 'ESPECES',
      }).expect(400);
      await post(`/customers/${client.id}/payments`, {
        montant: 5,
        moyen: 'CHEQUE',
      }).expect(400);
    });

    it('une vente annulée ne compte plus dans la dette', async () => {
      const other = await newCustomer('Annulation');
      const saleId = await creditSale(other.id, 6_000, 0);
      expect(data<Customer>(await get(`/customers/${other.id}`)).dette).toBe(
        6_000,
      );

      await prisma.sale.update({
        where: { id: saleId },
        data: { statut: 'ANNULEE' },
      });

      expect(data<Customer>(await get(`/customers/${other.id}`))).toMatchObject(
        { dette: 0, ventes: 0 },
      );
    });
  });

  describe('liste, résumé et fiche (CLI-02, CLI-04)', () => {
    beforeAll(async () => {
      await prisma.customerPayment.deleteMany({ where: { boutiqueId } });
      await prisma.salePayment.deleteMany({ where: { sale: { boutiqueId } } });
      await prisma.saleItem.deleteMany({ where: { sale: { boutiqueId } } });
      await prisma.sale.deleteMany({ where: { boutiqueId } });
      await prisma.customer.deleteMany({ where: { boutiqueId } });
      const grosse = await newCustomer('Grosse dette', {
        quartier: 'Madina',
        telephone: '655 00 00 01',
      });
      const petite = await newCustomer('Petite dette');
      await newCustomer('Sans dette');
      await creditSale(grosse.id, 30_000, 0);
      await creditSale(petite.id, 5_000, 0);
    });

    it('trié par dette décroissante, avec le total en tête', async () => {
      const res = await get(
        '/customers?avecDette=true&sortBy=dette&sortOrder=desc',
      ).expect(200);

      expect(data<Customer[]>(res).map((c) => [c.nom, c.dette])).toEqual([
        ['Grosse dette', 30_000],
        ['Petite dette', 5_000],
      ]);
      expect(
        data<{ totalDette: number; avecDette: number }>(
          await get('/customers/summary'),
        ),
      ).toEqual({
        totalDette: 35_000,
        avecDette: 2,
      });
    });

    it('recherche par nom, quartier ou chiffres du téléphone', async () => {
      for (const search of ['grosse', 'madina', '6550000']) {
        const res = await get(`/customers?search=${search}`).expect(200);
        expect(data<Customer[]>(res).map((c) => c.nom)).toEqual([
          'Grosse dette',
        ]);
      }
    });

    it('modifier, désactiver : la fiche reste, sa dette aussi', async () => {
      const list = data<Customer[]>(await get('/customers?search=petite'));
      const id = list[0]?.id ?? '';

      const res = await request(server)
        .patch(`/api/v1/customers/${id}`)
        .set(auth(admin))
        .send({ nom: 'Petite dette 2', quartier: 'Ratoma', actif: false })
        .expect(200);

      expect(data<Customer>(res)).toMatchObject({
        nom: 'Petite dette 2',
        actif: false,
        dette: 5_000,
      });
      expect(
        data<Customer[]>(await get('/customers?actif=false')).map((c) => c.nom),
      ).toEqual(['Petite dette 2']);
    });

    it('un client désactivé n’accepte plus de nouvelle vente', async () => {
      const inactive =
        data<Customer[]>(await get('/customers?actif=false'))[0]?.id ?? '';

      await post(
        '/sales',
        {
          customerId: inactive,
          lignes: [{ productId: PRODUIT, quantiteSaisie: 1 }],
          paiements: [],
        },
        vendeur,
      ).expect(400);
    });

    it('le vendeur ne peut pas modifier un client : 403 ; inconnu : 404', async () => {
      await request(server)
        .patch('/api/v1/customers/00000000-0000-4000-8000-0000000fffff')
        .set(auth(vendeur))
        .send({ nom: 'Zoé Zoé' })
        .expect(403);
      await request(server)
        .patch('/api/v1/customers/00000000-0000-4000-8000-0000000fffff')
        .set(auth(admin))
        .send({ nom: 'Zoé Zoé' })
        .expect(404);
      await get('/customers/00000000-0000-4000-8000-0000000fffff').expect(404);
    });
  });
});
