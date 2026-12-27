/**
 * Profils de boutique (ADR 0013) : le seed crée les bonnes données pour chaque profil, `GET /boutique`
 * renvoie le profil, les unités se rangent dans l'ordre du profil, et le pull les envoie à l'appareil.
 * Base PostgreSQL de test, vidée au démarrage.
 */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { SHOP_PROFILE_DATA, type ShopProfile } from '../prisma/default-data';
import { createShopWithProfile } from '../prisma/seed-shop';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/validation/validation-error';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN = { GENERAL: '622000111', ELECTRONIQUE: '622000222' } as const;

interface Envelope<T> {
  data: T;
}
interface UnitView {
  nom: string;
  code: string;
  decimale: boolean;
  ordre: number;
}

describe('Profils de boutique (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  const tokens = { GENERAL: '', ELECTRONIQUE: '' };
  const boutiques = { GENERAL: '', ELECTRONIQUE: '' };

  const get = (url: string, profil: ShopProfile) =>
    request(server)
      .get(`/api/v1${url}`)
      .set('Authorization', `Bearer ${tokens[profil]}`);
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;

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
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    for (const profil of ['GENERAL', 'ELECTRONIQUE'] as const) {
      const boutique = await createShopWithProfile(prisma, {
        nom: `Boutique ${profil}`,
        profil,
      });
      boutiques[profil] = boutique.id;
      await prisma.user.create({
        data: {
          boutiqueId: boutique.id,
          nom: 'Patron',
          identifiant: ADMIN[profil],
          passwordHash,
          role: 'ADMIN',
        },
      });
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ identifiant: ADMIN[profil], motDePasse: MOT_DE_PASSE })
        .expect(200);
      tokens[profil] = data<{ accessToken: string }>(res).accessToken;
    }
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe.each(['GENERAL', 'ELECTRONIQUE'] as const)('seed %s', (profil) => {
    const expected = SHOP_PROFILE_DATA[profil];

    it('enregistre le profil et le seuil d’alerte par défaut', async () => {
      const boutique = await prisma.boutique.findUniqueOrThrow({
        where: { id: boutiques[profil] },
      });
      expect(boutique.profil).toBe(profil);
      expect(Number(boutique.seuilParDefaut.toString())).toBe(
        expected.defaultThreshold,
      );
    });

    it('crée les unités, avec leurs décimales et leur ordre', async () => {
      const units = await prisma.unit.findMany({
        where: { boutiqueId: boutiques[profil] },
      });
      expect(units).toHaveLength(expected.units.length);
      expected.units.forEach((unit, index) => {
        expect(units.find((u) => u.code === unit.code)).toMatchObject({
          nom: unit.nom,
          decimale: unit.decimale,
          actif: true,
          ordre: expected.orderedUnits ? index + 1 : 0,
        });
      });
    });

    it('crée les catégories de produits et de dépenses', async () => {
      const where = { boutiqueId: boutiques[profil] };
      const categories = await prisma.category.findMany({ where });
      const expenses = await prisma.expenseCategory.findMany({ where });
      expect(categories.map((c) => c.nom).sort()).toEqual(
        [...expected.productCategories].sort(),
      );
      expect(expenses.map((c) => c.nom).sort()).toEqual(
        [...expected.expenseCategories].sort(),
      );
      expect(categories.every((c) => c.actif)).toBe(true);
    });
  });

  describe('GET /boutique', () => {
    it.each(['GENERAL', 'ELECTRONIQUE'] as const)(
      'renvoie le profil %s',
      async (profil) => {
        const res = await get('/boutique', profil).expect(200);
        expect(data<{ profil: string }>(res).profil).toBe(profil);
      },
    );

    it('le profil n’est pas modifiable depuis l’interface', async () => {
      await request(server)
        .patch('/api/v1/boutique')
        .set('Authorization', `Bearer ${tokens.GENERAL}`)
        .send({ profil: 'ELECTRONIQUE' })
        .expect(400);
      const boutique = await prisma.boutique.findUniqueOrThrow({
        where: { id: boutiques.GENERAL },
      });
      expect(boutique.profil).toBe('GENERAL');
    });
  });

  describe('GET /units', () => {
    it('ELECTRONIQUE : l’ordre du profil, « pièce » en tête', async () => {
      const units = data<UnitView[]>(await get('/units', 'ELECTRONIQUE'));
      expect(units.map((u) => u.nom)).toEqual(
        SHOP_PROFILE_DATA.ELECTRONIQUE.units.map((u) => u.nom),
      );
      expect(units[0]?.code).toBe('PIECE');
    });

    it('GENERAL : toujours trié par nom, comme avant', async () => {
      const units = data<UnitView[]>(await get('/units', 'GENERAL'));
      // L’ancien tri : par nom, tel que la base le range.
      const byName = await prisma.unit.findMany({
        where: { boutiqueId: boutiques.GENERAL },
        orderBy: { nom: 'asc' },
      });
      expect(units.map((u) => u.nom)).toEqual(byName.map((u) => u.nom));
      expect(units.every((u) => u.ordre === 0)).toBe(true);
    });

    it('ELECTRONIQUE : une unité créée ensuite passe en dernier', async () => {
      const created = await request(server)
        .post('/api/v1/units')
        .set('Authorization', `Bearer ${tokens.ELECTRONIQUE}`)
        .send({ nom: 'bobine', decimale: false })
        .expect(201);
      expect(data<UnitView>(created).ordre).toBe(12);
      const units = data<UnitView[]>(await get('/units', 'ELECTRONIQUE'));
      expect(units[units.length - 1]?.nom).toBe('bobine');
    });

    it('GENERAL : une unité créée ensuite garde ordre 0', async () => {
      const created = await request(server)
        .post('/api/v1/units')
        .set('Authorization', `Bearer ${tokens.GENERAL}`)
        .send({ nom: 'bobine', decimale: false })
        .expect(201);
      expect(data<UnitView>(created).ordre).toBe(0);
    });
  });

  describe('GET /sync/pull', () => {
    it('envoie le profil de la boutique à l’appareil, pour les suggestions hors ligne', async () => {
      for (const profil of ['GENERAL', 'ELECTRONIQUE'] as const) {
        const res = await get('/sync/pull?since=0', profil).expect(200);
        expect(
          data<{ boutique: { profil: string } }>(res).boutique.profil,
        ).toBe(profil);
      }
    });

    it('un vendeur reçoit aussi le profil et l’ordre des unités', async () => {
      await prisma.user.create({
        data: {
          boutiqueId: boutiques.ELECTRONIQUE,
          nom: 'Vendeur',
          identifiant: '622000333',
          passwordHash: await bcrypt.hash(MOT_DE_PASSE, 4),
          role: 'VENDEUR',
        },
      });
      const login = await request(server)
        .post('/api/v1/auth/login')
        .send({ identifiant: '622000333', motDePasse: MOT_DE_PASSE })
        .expect(200);
      const token = data<{ accessToken: string }>(login).accessToken;
      const res = await request(server)
        .get('/api/v1/sync/pull?since=0')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const page = data<{
        boutique: { profil: string };
        unites: { nom: string; ordre: number }[];
      }>(res);
      expect(page.boutique.profil).toBe('ELECTRONIQUE');
      expect(page.unites.find((u) => u.nom === 'paire')?.ordre).toBe(2);
    });

    it('envoie l’ordre des unités à l’appareil', async () => {
      const res = await get('/sync/pull?since=0', 'ELECTRONIQUE').expect(200);
      const unites = data<{
        unites: { code?: string; nom: string; ordre: number }[];
      }>(res).unites;
      const piece = unites.find((u) => u.nom === 'pièce');
      const paire = unites.find((u) => u.nom === 'paire');
      expect(piece?.ordre).toBe(1);
      expect(paire?.ordre).toBe(2);
    });
  });
});
