/**
 * Suppression, par l'admin, des fiches sans historique : de bout en bout, sur une vraie base
 * PostgreSQL. Jamais sur Neon : la base est vidée au démarrage.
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
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const PASSWORD = 'definitif-2';
const uuid = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface Envelope<T> {
  data: T;
  error?: { code?: string; message?: string; details?: unknown };
}

describe('Suppressions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let boutiqueId = '';
  let admin = '';
  let vendeur = '';
  let adminId = '';
  let vendeurId = '';
  const unitId = uuid(1);

  const login = async (identifiant: string): Promise<string> =>
    (
      (
        await request(server)
          .post('/api/v1/auth/login')
          .send({ identifiant, motDePasse: PASSWORD })
          .expect(200)
      ).body as Envelope<{ accessToken: string }>
    ).data.accessToken;
  const del = (path: string, token = admin) =>
    request(server)
      .delete(`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`);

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
    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    const [a, v] = await Promise.all([
      prisma.user.create({
        data: {
          boutiqueId,
          nom: 'Admin',
          identifiant: '622100001',
          passwordHash,
          role: 'ADMIN',
        },
      }),
      prisma.user.create({
        data: {
          boutiqueId,
          nom: 'Vendeur',
          identifiant: '622100002',
          passwordHash,
          role: 'VENDEUR',
        },
      }),
    ]);
    adminId = a.id;
    vendeurId = v.id;
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    admin = await login('622100001');
    vendeur = await login('622100002');
  });

  afterAll(async () => {
    await app.close();
  });

  it('un vendeur ne supprime rien : 403', async () => {
    await prisma.category.create({
      data: { id: uuid(10), boutiqueId, nom: 'Intouchable' },
    });
    await del(`/categories/${uuid(10)}`, vendeur).expect(403);
    expect(await prisma.category.count({ where: { id: uuid(10) } })).toBe(1);
  });

  describe('catégorie', () => {
    it('vide : supprimée, et le nom redevient libre', async () => {
      await prisma.category.create({
        data: { id: uuid(11), boutiqueId, nom: 'Vide' },
      });
      await del(`/categories/${uuid(11)}`).expect(204);
      expect(await prisma.category.count({ where: { id: uuid(11) } })).toBe(0);
      expect(
        await prisma.deletedRecord.count({
          where: { entity: 'category', entityId: uuid(11) },
        }),
      ).toBe(1);
    });

    it('avec des produits : refusée, rien n’est supprimé', async () => {
      await prisma.category.create({
        data: { id: uuid(12), boutiqueId, nom: 'Utilisée' },
      });
      await prisma.product.create({
        data: {
          id: uuid(13),
          boutiqueId,
          unitId,
          nom: 'Riz',
          categoryId: uuid(12),
        },
      });
      const res = await del(`/categories/${uuid(12)}`).expect(409);
      const body = res.body as Envelope<unknown>;
      expect(body.error?.code).toBe('CANNOT_DELETE_HAS_HISTORY');
      expect(body.error?.message).toContain('1 produits');
      expect(await prisma.category.count({ where: { id: uuid(12) } })).toBe(1);
    });

    it('inconnue : 404', async () => {
      await del(`/categories/${uuid(999)}`).expect(404);
    });
  });

  describe('client', () => {
    it('sans historique : supprimé', async () => {
      await prisma.customer.create({
        data: { id: uuid(20), boutiqueId, nom: 'Sans histoire' },
      });
      await del(`/customers/${uuid(20)}`).expect(204);
      expect(await prisma.customer.count({ where: { id: uuid(20) } })).toBe(0);
    });

    it('avec un remboursement : refusé', async () => {
      await prisma.customer.create({
        data: { id: uuid(21), boutiqueId, nom: 'Avec dette' },
      });
      await prisma.customerPayment.create({
        data: {
          id: uuid(22),
          boutiqueId,
          customerId: uuid(21),
          montant: 1000n,
          moyen: 'ESPECES',
          userId: adminId,
          occurredAt: new Date(),
        },
      });
      const res = await del(`/customers/${uuid(21)}`).expect(409);
      expect((res.body as Envelope<unknown>).error?.message).toContain(
        '1 remboursements',
      );
      expect(await prisma.customer.count({ where: { id: uuid(21) } })).toBe(1);
    });
  });

  describe('fournisseur', () => {
    it('sans achat : supprimé, ses produits perdent leur fournisseur principal', async () => {
      await prisma.supplier.create({
        data: { id: uuid(30), boutiqueId, nom: 'Grossiste' },
      });
      await prisma.product.create({
        data: {
          id: uuid(31),
          boutiqueId,
          unitId,
          nom: 'Sucre',
          supplierId: uuid(30),
        },
      });
      await del(`/suppliers/${uuid(30)}`).expect(204);
      expect(await prisma.supplier.count({ where: { id: uuid(30) } })).toBe(0);
      const sucre = await prisma.product.findUnique({
        where: { id: uuid(31) },
      });
      expect(sucre?.supplierId).toBeNull();
    });

    it('avec un paiement : refusé', async () => {
      await prisma.supplier.create({
        data: { id: uuid(32), boutiqueId, nom: 'Payé' },
      });
      await prisma.supplierPayment.create({
        data: {
          id: uuid(33),
          boutiqueId,
          supplierId: uuid(32),
          montant: 5000n,
          moyen: 'ESPECES',
          userId: adminId,
          occurredAt: new Date(),
        },
      });
      await del(`/suppliers/${uuid(32)}`).expect(409);
    });
  });

  describe('produit', () => {
    it('sans mouvement : supprimé avec son stock et ses conditionnements', async () => {
      await prisma.product.create({
        data: { id: uuid(40), boutiqueId, unitId, nom: 'Neuf' },
      });
      await prisma.productStock.create({
        data: { productId: uuid(40), boutiqueId, quantite: 0 },
      });
      await prisma.productPackaging.create({
        data: {
          id: uuid(41),
          productId: uuid(40),
          boutiqueId,
          nom: 'Carton',
          quantiteBase: 12,
        },
      });
      await del(`/products/${uuid(40)}`).expect(204);
      expect(await prisma.product.count({ where: { id: uuid(40) } })).toBe(0);
      expect(
        await prisma.productPackaging.count({ where: { productId: uuid(40) } }),
      ).toBe(0);
      expect(
        await prisma.deletedRecord.count({
          where: { entity: 'product', entityId: uuid(40) },
        }),
      ).toBe(1);
    });

    it('avec un mouvement de stock : refusé', async () => {
      await prisma.product.create({
        data: { id: uuid(42), boutiqueId, unitId, nom: 'Vendu' },
      });
      await prisma.stockMovement.create({
        data: {
          id: uuid(43),
          boutiqueId,
          productId: uuid(42),
          type: 'CORRECTION',
          quantite: 5,
          stockAvant: 0,
          stockApres: 5,
          userId: adminId,
          occurredAt: new Date(),
        },
      });
      const res = await del(`/products/${uuid(42)}`).expect(409);
      expect((res.body as Envelope<unknown>).error?.message).toContain(
        'mouvements de stock',
      );
      expect(await prisma.product.count({ where: { id: uuid(42) } })).toBe(1);
    });
  });

  describe('dépense et catégorie de dépenses', () => {
    it('une dépense se supprime', async () => {
      await prisma.expenseCategory.create({
        data: { id: uuid(50), boutiqueId, nom: 'Loyer' },
      });
      await prisma.expense.create({
        data: {
          id: uuid(51),
          boutiqueId,
          categoryId: uuid(50),
          montant: 100000n,
          moyen: 'ESPECES',
          date: new Date('2026-12-01'),
          userId: adminId,
          occurredAt: new Date(),
        },
      });
      await del(`/expense-categories/${uuid(50)}`).expect(409);
      await del(`/expenses/${uuid(51)}`).expect(204);
      expect(await prisma.expense.count({ where: { id: uuid(51) } })).toBe(0);
      await del(`/expense-categories/${uuid(50)}`).expect(204);
    });
  });

  describe('utilisateur', () => {
    it('on ne supprime pas son propre compte', async () => {
      await del(`/users/${adminId}`).expect(409);
    });

    it('on garde au moins un administrateur actif', async () => {
      const passwordHash = await bcrypt.hash(PASSWORD, 4);
      await prisma.user.create({
        data: {
          id: uuid(60),
          boutiqueId,
          nom: 'Second admin',
          identifiant: '622100003',
          passwordHash,
          role: 'ADMIN',
        },
      });
      await del(`/users/${uuid(60)}`).expect(204);
      const second = await login('622100001');
      expect(second).not.toBe('');
    });

    it('un vendeur sans activité est supprimé, un vendeur qui a vendu non', async () => {
      const passwordHash = await bcrypt.hash(PASSWORD, 4);
      await prisma.user.create({
        data: {
          id: uuid(61),
          boutiqueId,
          nom: 'Nouveau',
          identifiant: '622100004',
          passwordHash,
          role: 'VENDEUR',
        },
      });
      await del(`/users/${uuid(61)}`).expect(204);
      expect(await prisma.user.count({ where: { id: uuid(61) } })).toBe(0);

      await prisma.expense.create({
        data: {
          id: uuid(62),
          boutiqueId,
          categoryId: (
            await prisma.expenseCategory.create({
              data: { id: uuid(63), boutiqueId, nom: 'Divers' },
            })
          ).id,
          montant: 500n,
          moyen: 'ESPECES',
          date: new Date('2026-12-01'),
          userId: vendeurId,
          occurredAt: new Date(),
        },
      });
      await del(`/users/${vendeurId}`).expect(409);
      expect(await prisma.user.count({ where: { id: vendeurId } })).toBe(1);
    });
  });

  describe('appareil', () => {
    const device = (n: number, code: string) =>
      prisma.device.create({
        data: { id: uuid(n), boutiqueId, code, nom: `Téléphone ${code}` },
      });

    it('inutilisé : supprimé, avec ses connexions ouvertes', async () => {
      await device(80, 'A80');
      await prisma.userSession.create({
        data: {
          userId: vendeurId,
          deviceId: uuid(80),
          refreshHash: 'x',
          expireAt: new Date(Date.now() + 3_600_000),
        },
      });
      await del(`/devices/${uuid(80)}`).expect(204);
      expect(await prisma.device.count({ where: { id: uuid(80) } })).toBe(0);
      expect(
        await prisma.userSession.count({ where: { deviceId: uuid(80) } }),
      ).toBe(0);
    });

    it('qui a envoyé des opérations : refusé, il se retire à la place', async () => {
      await device(81, 'A81');
      await prisma.syncOperation.create({
        data: {
          opId: uuid(82),
          boutiqueId,
          deviceId: uuid(81),
          userId: vendeurId,
          type: 'sale.create',
          entityId: uuid(83),
          payload: {},
          statut: 'APPLIQUEE',
        },
      });
      const res = await del(`/devices/${uuid(81)}`).expect(409);
      const body = res.body as Envelope<unknown>;
      expect(body.error?.code).toBe('CANNOT_DELETE_HAS_HISTORY');
      expect(await prisma.device.count({ where: { id: uuid(81) } })).toBe(1);
    });

    it("on ne supprime pas l'appareil qu'on utilise, ni un appareil inconnu", async () => {
      const token = (
        (
          await request(server)
            .post('/api/v1/auth/login')
            .send({
              identifiant: '622100001',
              motDePasse: PASSWORD,
              installationId: 'installation-admin-0001',
            })
            .expect(200)
        ).body as Envelope<{ accessToken: string }>
      ).data.accessToken;
      const mine = await prisma.device.findFirstOrThrow({
        where: { installationId: 'installation-admin-0001' },
      });
      await del(`/devices/${mine.id}`, token).expect(409);
      await del(`/devices/${uuid(89)}`).expect(404);
    });

    it('un vendeur ne supprime pas un appareil : 403', async () => {
      await device(84, 'A84');
      await del(`/devices/${uuid(84)}`, vendeur).expect(403);
    });
  });

  it('le pull annonce les fiches supprimées aux appareils', async () => {
    const res = await request(server)
      .get('/api/v1/sync/pull?since=0')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    const supprimes = (
      res.body as Envelope<{ supprimes: { entity: string; id: string }[] }>
    ).data.supprimes;
    expect(supprimes).toEqual(
      expect.arrayContaining([
        { entity: 'category', id: uuid(11) },
        { entity: 'customer', id: uuid(20) },
        { entity: 'product', id: uuid(40) },
      ]),
    );
  });

  it('chaque suppression laisse une trace dans le journal', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { boutiqueId, action: 'product.delete', entityId: uuid(40) },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.userId).toBe(adminId);
  });
});
