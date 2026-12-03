/**
 * D-01 : dépenses et catégories de dépenses sur une vraie base PostgreSQL. Il touche à l'argent :
 * les totaux ne doivent jamais compter une dépense annulée. Jamais sur Neon : base vidée au démarrage.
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
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { total: number };
}
interface Category {
  id: string;
  nom: string;
  actif: boolean;
  depenses: number;
}
interface Expense {
  id: string;
  categoryId: string;
  categorie: string;
  montant: number;
  moyen: string;
  date: string;
  description: string | null;
  creePar: string;
  annulation: { motif: string; par: string } | null;
}
interface Summary {
  total: number;
  nombre: number;
  parCategorie: { categorie: string; total: number; nombre: number }[];
}
interface ErrorBody {
  error: { code?: string };
}

describe('Dépenses (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let loyer = '';
  let transport = '';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, body: object, token = admin) =>
    request(server).post(`/api/v1${path}`).set(auth(token)).send(body);
  const patch = (path: string, body: object, token = admin) =>
    request(server).patch(`/api/v1${path}`).set(auth(token)).send(body);
  const spend = async (extra: object = {}) =>
    data<Expense>(
      await post('/expenses', {
        categoryId: loyer,
        montant: 100_000,
        moyen: 'ESPECES',
        date: '2026-12-02',
        ...extra,
      }).expect(201),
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
    server = app.getHttpServer() as App;

    await resetDatabase(prisma);
    const boutique = await prisma.boutique.create({ data: { nom: 'Test' } });
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    await prisma.user.createMany({
      data: [
        {
          boutiqueId: boutique.id,
          nom: 'Admin',
          identifiant: '622000111',
          passwordHash,
          role: 'ADMIN',
        },
        {
          boutiqueId: boutique.id,
          nom: 'Aminata',
          identifiant: '622000222',
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    admin = await login('622000111');
    vendeur = await login('622000222');
    loyer = data<Category>(
      await post('/expense-categories', { nom: 'Loyer' }).expect(201),
    ).id;
    transport = data<Category>(
      await post('/expense-categories', { nom: 'Transport' }).expect(201),
    ).id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('tout est réservé à l’admin : session exigée, le vendeur reçoit 403', async () => {
    await request(server).get('/api/v1/expenses').expect(401);
    await get('/expenses', vendeur).expect(403);
    await post(
      '/expenses',
      { categoryId: loyer, montant: 1, moyen: 'ESPECES', date: '2026-12-02' },
      vendeur,
    ).expect(403);
    await get('/expense-categories', vendeur).expect(403);
  });

  describe('catégories', () => {
    it('une catégorie existe une seule fois, sans tenir compte de la casse ni des accents', async () => {
      const res = await post('/expense-categories', { nom: ' LOYER ' }).expect(
        409,
      );

      expect((res.body as ErrorBody).error.code).toBe('NAME_ALREADY_USED');
    });

    it('renommer, désactiver ; la liste compte les dépenses de chacune', async () => {
      await spend();
      const renamed = await patch(`/expense-categories/${transport}`, {
        nom: 'Transport et livraison',
      }).expect(200);
      expect(data<Category>(renamed).nom).toBe('Transport et livraison');
      const list = data<Category[]>(
        await get('/expense-categories').expect(200),
      );
      expect(list.find((c) => c.id === loyer)?.depenses).toBe(1);
      await patch(`/expense-categories/${transport}`, {
        nom: 'Transport',
      }).expect(200);
      await patch('/expense-categories/00000000-0000-4000-8000-0000000fffff', {
        actif: false,
      }).expect(404);
    });

    it('une catégorie désactivée n’accepte plus de nouvelle dépense, ses dépenses restent', async () => {
      const temporary = data<Category>(
        await post('/expense-categories', { nom: 'Temporaire' }).expect(201),
      ).id;
      const before = await spend({ categoryId: temporary });
      await patch(`/expense-categories/${temporary}`, { actif: false }).expect(
        200,
      );

      await post('/expenses', {
        categoryId: temporary,
        montant: 5_000,
        moyen: 'ESPECES',
        date: '2026-12-02',
      }).expect(400);

      expect(
        data<Expense>(await get(`/expenses/${before.id}`).expect(200))
          .categorie,
      ).toBe('Temporaire');
    });
  });

  describe('saisir une dépense (DEP-01)', () => {
    it('catégorie, montant, moyen, date, description', async () => {
      const expense = await spend({
        montant: 250_000,
        moyen: 'ORANGE_MONEY',
        description: '  Électricité de novembre ',
      });

      expect(expense).toMatchObject({
        categorie: 'Loyer',
        montant: 250_000,
        moyen: 'ORANGE_MONEY',
        date: '2026-12-02',
        description: 'Électricité de novembre',
        creePar: 'Admin',
        annulation: null,
      });
    });

    it('rejouer la même dépense (id créé sur l’appareil) ne la duplique pas', async () => {
      const id = randomUUID();
      const first = await spend({ id, montant: 42_000 });
      const second = await spend({ id, montant: 42_000 });

      expect(second.id).toBe(first.id);
      expect(await prisma.expense.count({ where: { id } })).toBe(1);
    });

    it('six envois simultanés de la même dépense : une seule', async () => {
      const id = randomUUID();
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          post('/expenses', {
            id,
            categoryId: loyer,
            montant: 11_000,
            moyen: 'ESPECES',
            date: '2026-12-02',
          }),
        ),
      );

      expect(results.every((r) => r.status === 201)).toBe(true);
      expect(await prisma.expense.count({ where: { id } })).toBe(1);
    });

    it('refuse un montant nul, une date mal écrite, un moyen inconnu, un champ en trop : 400', async () => {
      const base = {
        categoryId: loyer,
        montant: 1_000,
        moyen: 'ESPECES',
        date: '2026-12-02',
      };
      for (const bad of [
        { ...base, montant: 0 },
        { ...base, montant: -5 },
        { ...base, montant: 1.5 },
        { ...base, date: '02/12/2026' },
        { ...base, moyen: 'CHEQUE' },
        { ...base, categoryId: 'pas-un-uuid' },
        { ...base, total: 5 },
      ]) {
        await post('/expenses', bad).expect(400);
      }
    });

    it('une catégorie d’une autre boutique ou inconnue : 400', async () => {
      await post('/expenses', {
        categoryId: '00000000-0000-4000-8000-0000000fffff',
        montant: 1_000,
        moyen: 'ESPECES',
        date: '2026-12-02',
      }).expect(400);
    });
  });

  describe('modifier et annuler', () => {
    it('modifier change seulement ce qui est donné ; une description vidée est effacée', async () => {
      const expense = await spend({ description: 'À corriger' });

      const res = await patch(`/expenses/${expense.id}`, {
        montant: 120_000,
        description: '',
      }).expect(200);

      expect(data<Expense>(res)).toMatchObject({
        montant: 120_000,
        description: null,
        categorie: 'Loyer',
      });
    });

    it('annuler avec un motif : la dépense reste visible, marquée annulée', async () => {
      const expense = await spend();

      const res = await post(`/expenses/${expense.id}/cancel`, {
        motif: '  Saisie en double ',
      }).expect(201);

      expect(data<Expense>(res).annulation).toMatchObject({
        motif: 'Saisie en double',
        par: 'Admin',
      });
      expect(
        data<Expense>(await get(`/expenses/${expense.id}`).expect(200))
          .annulation,
      ).not.toBeNull();
    });

    it('le motif est obligatoire : 400', async () => {
      const expense = await spend();

      await post(`/expenses/${expense.id}/cancel`, {}).expect(400);
      await post(`/expenses/${expense.id}/cancel`, { motif: 'x' }).expect(400);
    });

    it('annuler deux fois ou modifier une annulée : EXPENSE_CANCELLED (409)', async () => {
      const expense = await spend();
      await post(`/expenses/${expense.id}/cancel`, { motif: 'Erreur' }).expect(
        201,
      );

      const again = await post(`/expenses/${expense.id}/cancel`, {
        motif: 'Erreur',
      }).expect(409);
      const edit = await patch(`/expenses/${expense.id}`, {
        montant: 1,
      }).expect(409);

      expect((again.body as ErrorBody).error.code).toBe('EXPENSE_CANCELLED');
      expect((edit.body as ErrorBody).error.code).toBe('EXPENSE_CANCELLED');
    });

    it('cinq annulations simultanées : une seule passe', async () => {
      const expense = await spend();

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          post(`/expenses/${expense.id}/cancel`, { motif: 'Erreur' }),
        ),
      );

      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    });

    it('dépense inconnue : 404', async () => {
      const unknown = '00000000-0000-4000-8000-0000000fffff';
      await get(`/expenses/${unknown}`).expect(404);
      await patch(`/expenses/${unknown}`, { montant: 1 }).expect(404);
      await post(`/expenses/${unknown}/cancel`, { motif: 'Erreur' }).expect(
        404,
      );
    });
  });

  describe('liste et totaux', () => {
    beforeAll(async () => {
      await prisma.expense.deleteMany({});
      await spend({
        categoryId: loyer,
        montant: 200_000,
        date: '2026-11-30',
        description: 'Loyer de novembre',
      });
      await spend({ categoryId: loyer, montant: 50_000, date: '2026-12-02' });
      await spend({
        categoryId: transport,
        montant: 30_000,
        date: '2026-12-03',
        description: 'Livraison du grossiste',
      });
      const cancelled = await spend({
        categoryId: transport,
        montant: 999_000,
        date: '2026-12-03',
      });
      await post(`/expenses/${cancelled.id}/cancel`, {
        motif: 'Erreur',
      }).expect(201);
    });

    it('la liste montre tout, la plus récente d’abord, avec les annulées marquées', async () => {
      const res = await get('/expenses').expect(200);

      const items = data<Expense[]>(res);
      expect(items).toHaveLength(4);
      expect(items.map((e) => e.date)).toEqual([
        '2026-12-03',
        '2026-12-03',
        '2026-12-02',
        '2026-11-30',
      ]);
      expect(items.filter((e) => e.annulation !== null)).toHaveLength(1);
      expect((res.body as Envelope<Expense[]>).meta?.total).toBe(4);
    });

    it('période, catégorie, statut, recherche et tri par montant', async () => {
      expect(
        data<Expense[]>(
          await get('/expenses?from=2026-12-01&to=2026-12-31').expect(200),
        ),
      ).toHaveLength(3);
      expect(
        data<Expense[]>(
          await get(`/expenses?categoryId=${transport}`).expect(200),
        ),
      ).toHaveLength(2);
      expect(
        data<Expense[]>(await get('/expenses?statut=ANNULEE').expect(200)),
      ).toHaveLength(1);
      expect(
        data<Expense[]>(await get('/expenses?statut=ACTIVE').expect(200)),
      ).toHaveLength(3);
      expect(
        data<Expense[]>(
          await get('/expenses?search=grossiste').expect(200),
        ).map((e) => e.montant),
      ).toEqual([30_000]);
      expect(
        data<Expense[]>(await get('/expenses?search=transport').expect(200)),
      ).toHaveLength(2);
      const byAmount = data<Expense[]>(
        await get(
          '/expenses?sortBy=montant&sortOrder=desc&statut=ACTIVE',
        ).expect(200),
      );
      expect(byAmount.map((e) => e.montant)).toEqual([200_000, 50_000, 30_000]);
    });

    it('le résumé exclut les annulées et groupe par catégorie, la plus grosse d’abord', async () => {
      const res = await get('/expenses/summary').expect(200);

      expect(data<Summary>(res)).toEqual({
        total: 280_000,
        nombre: 3,
        parCategorie: [
          { categoryId: loyer, categorie: 'Loyer', total: 250_000, nombre: 2 },
          {
            categoryId: transport,
            categorie: 'Transport',
            total: 30_000,
            nombre: 1,
          },
        ],
      });
      const december = data<Summary>(
        await get('/expenses/summary?from=2026-12-01&to=2026-12-31').expect(
          200,
        ),
      );
      expect(december.total).toBe(80_000);
    });

    it('refuse une date ou un statut mal formés : 400', async () => {
      await get('/expenses?from=hier').expect(400);
      await get('/expenses?statut=PERDUE').expect(400);
      await get('/expenses?sortBy=prix').expect(400);
    });
  });
});
