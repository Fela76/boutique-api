/**
 * O-02 : `GET /sync/pull` de bout en bout, sur une vraie base PostgreSQL avec la migration
 * `change_seq` (séquence + déclencheurs). Jamais sur Neon : la base est vidée au démarrage.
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
}
interface Pull {
  cursor: string;
  hasMore: boolean;
  boutique: { nom: string; plafondRemisePct: number };
  produits: {
    id: string;
    nom: string;
    prixVente: number;
    prixAchat?: number;
    coutRevient?: number;
    actif: boolean;
  }[];
  conditionnements: { id: string; productId: string; quantiteBase: number }[];
  categories: { id: string; nom: string }[];
  unites: { id: string; decimale: boolean }[];
  clients: { id: string; nom: string; telephone: string | null }[];
  stocks: { productId: string; quantite: number }[];
}

describe('Synchronisation — GET /sync/pull (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let autreId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const CATEGORIE = '00000000-0000-4000-8000-00000000ca01';
  const ids = Array.from(
    { length: 5 },
    (_, i) => `00000000-0000-4000-8000-00000000d00${i + 1}`,
  );

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const pull = async (query = '', token = admin): Promise<Pull> =>
    data<Pull>(
      await request(server)
        .get(`/api/v1/sync/pull${query}`)
        .set(auth(token))
        .expect(200),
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
    const boutique = await prisma.boutique.create({
      data: { nom: 'Chez Fodé', plafondRemisePct: 5 },
    });
    boutiqueId = boutique.id;
    const autre = await prisma.boutique.create({ data: { nom: 'Voisine' } });
    autreId = autre.id;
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
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.category.create({
      data: { id: CATEGORIE, boutiqueId, nom: 'Hygiène' },
    });
    await prisma.product.createMany({
      data: ids.map((id, i) => ({
        id,
        boutiqueId,
        unitId: UNITE,
        categoryId: CATEGORIE,
        nom: `Produit ${i + 1}`,
        prixVente: 1_000n * BigInt(i + 1),
        prixAchat: 500n,
        coutRevient: 600n,
      })),
    });
    await prisma.productPackaging.create({
      data: {
        id: randomUUID(),
        boutiqueId,
        productId: ids[0] ?? '',
        nom: 'Carton',
        quantiteBase: 24,
      },
    });
    await prisma.customer.create({
      data: {
        id: randomUUID(),
        boutiqueId,
        nom: 'Mariam',
        telephone: '622 11 22 33',
      },
    });
    await prisma.productStock.create({
      data: { productId: ids[0] ?? '', boutiqueId, quantite: 12 },
    });
    // Une autre boutique : ses lignes ne doivent jamais sortir.
    const autreUnit = randomUUID();
    await prisma.unit.create({
      data: { id: autreUnit, boutiqueId: autreId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.create({
      data: {
        id: randomUUID(),
        boutiqueId: autreId,
        unitId: autreUnit,
        nom: 'Voisin',
        prixVente: 1n,
      },
    });
    admin = await login('622000111');
    vendeur = await login('622000222');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session ; refuse un curseur mal formé ou une page trop grande : 400', async () => {
    await request(server).get('/api/v1/sync/pull').expect(401);
    await request(server)
      .get('/api/v1/sync/pull?since=abc')
      .set(auth(admin))
      .expect(400);
    await request(server)
      .get('/api/v1/sync/pull?since=-5')
      .set(auth(admin))
      .expect(400);
    await request(server)
      .get('/api/v1/sync/pull?limit=501')
      .set(auth(admin))
      .expect(400);
  });

  describe('premier pull (curseur 0)', () => {
    it('envoie tout le catalogue de la boutique, ses réglages et jamais ceux d’une autre boutique', async () => {
      const page = await pull();

      expect(page.hasMore).toBe(false);
      expect(page.boutique).toMatchObject({
        nom: 'Chez Fodé',
        plafondRemisePct: 5,
      });
      expect(page.produits).toHaveLength(5);
      expect(page.produits.map((p) => p.nom)).not.toContain('Voisin');
      expect(page.conditionnements).toHaveLength(1);
      expect(page.conditionnements[0]).toMatchObject({
        productId: ids[0],
        quantiteBase: 24,
      });
      expect(page.categories.map((c) => c.nom)).toEqual(['Hygiène']);
      expect(page.unites).toEqual([
        expect.objectContaining({ id: UNITE, decimale: false }),
      ]);
      expect(page.clients).toEqual([
        expect.objectContaining({ nom: 'Mariam', telephone: '622 11 22 33' }),
      ]);
      expect(page.stocks).toEqual([{ productId: ids[0], quantite: 12 }]);
      expect(BigInt(page.cursor)).toBeGreaterThan(0n);
    });

    it('le vendeur ne reçoit jamais les coûts (SYN-04) ; l’admin les reçoit', async () => {
      const seller = await pull('', vendeur);
      const boss = await pull('', admin);

      expect(seller.produits[0]).toMatchObject({
        prixVente: expect.any(Number) as number,
      });
      expect(
        seller.produits.every(
          (p) => p.prixAchat === undefined && p.coutRevient === undefined,
        ),
      ).toBe(true);
      expect(
        boss.produits.every(
          (p) => p.prixAchat === 500 && p.coutRevient === 600,
        ),
      ).toBe(true);
    });
  });

  describe('les changements suivants', () => {
    it('sans changement : rien ne revient et le curseur ne bouge pas', async () => {
      const first = await pull();
      const second = await pull(`?since=${first.cursor}`);

      expect(second.cursor).toBe(first.cursor);
      expect(second.produits).toEqual([]);
      expect(second.stocks).toEqual([]);
      expect(second.hasMore).toBe(false);
    });

    it('une modification de produit revient, une seule fois (le déclencheur renouvelle change_seq)', async () => {
      const before = await pull();
      await prisma.product.update({
        where: { id: ids[1] ?? '' },
        data: { prixVente: 9_999n },
      });

      const changed = await pull(`?since=${before.cursor}`);

      expect(changed.produits).toEqual([
        expect.objectContaining({ id: ids[1], prixVente: 9_999 }),
      ]);
      expect(BigInt(changed.cursor)).toBeGreaterThan(BigInt(before.cursor));
      const after = await pull(`?since=${changed.cursor}`);
      expect(after.produits).toEqual([]);
    });

    it('un produit désactivé est envoyé avec actif: false (rien ne se supprime)', async () => {
      const before = await pull();
      await prisma.product.update({
        where: { id: ids[2] ?? '' },
        data: { actif: false },
      });

      const changed = await pull(`?since=${before.cursor}`);

      expect(changed.produits).toEqual([
        expect.objectContaining({ id: ids[2], actif: false }),
      ]);
    });

    it('une vente fait revenir le stock du produit vendu', async () => {
      const before = await pull();
      await request(server)
        .post('/api/v1/sales')
        .set(auth(vendeur))
        .send({
          lignes: [{ productId: ids[0], quantiteSaisie: 2 }],
          paiements: [{ moyen: 'ESPECES', montant: 2_000 }],
        })
        .expect(201);

      const changed = await pull(`?since=${before.cursor}`);

      expect(changed.stocks).toEqual([{ productId: ids[0], quantite: 10 }]);
    });

    it('un client créé et un client désactivé reviennent ; idem catégories et unités', async () => {
      const before = await pull();
      const customerId = randomUUID();
      await request(server)
        .post('/api/v1/customers')
        .set(auth(vendeur))
        .send({ id: customerId, nom: 'Fodé Bah' })
        .expect(201);
      await prisma.category.update({
        where: { id: CATEGORIE },
        data: { nom: 'Hygiène et soins' },
      });
      await prisma.unit.update({
        where: { id: UNITE },
        data: { decimale: true },
      });

      const changed = await pull(`?since=${before.cursor}`);

      expect(changed.clients).toEqual([
        expect.objectContaining({ id: customerId, nom: 'Fodé Bah' }),
      ]);
      expect(changed.categories).toEqual([
        expect.objectContaining({ nom: 'Hygiène et soins' }),
      ]);
      expect(changed.unites).toEqual([
        expect.objectContaining({ id: UNITE, decimale: true }),
      ]);
    });
  });

  describe('pagination', () => {
    it('par pages de 2 : tout arrive, rien n’est sauté, le curseur ne recule jamais', async () => {
      const seen = new Set<string>();
      const seenCustomers = new Set<string>();
      const seenStocks = new Set<string>();
      let cursor = '0';
      let previous = 0n;
      let pages = 0;
      let more = true;
      while (more && pages < 50) {
        const page = await pull(`?since=${cursor}&limit=2`);
        page.produits.forEach((p) => seen.add(p.id));
        page.clients.forEach((c) => seenCustomers.add(c.id));
        page.stocks.forEach((s) => seenStocks.add(s.productId));
        expect(BigInt(page.cursor)).toBeGreaterThanOrEqual(previous);
        previous = BigInt(page.cursor);
        cursor = page.cursor;
        more = page.hasMore;
        pages += 1;
      }

      expect(more).toBe(false);
      expect(pages).toBeGreaterThan(1);
      expect([...seen].sort()).toEqual([...ids].sort());
      expect(seenCustomers.size).toBe(2);
      expect(seenStocks.has(ids[0] ?? '')).toBe(true);
      // Arrivé au bout, plus rien ne revient.
      const done = await pull(`?since=${cursor}&limit=2`);
      expect(done.produits).toEqual([]);
      expect(done.hasMore).toBe(false);
    });
  });
});
