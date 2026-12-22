/**
 * Les photos ne voyagent pas dans `GET /sync/pull` : seulement une adresse versionnée, servie à part
 * par `GET /products/:id/image` (cache long). Sur une vraie base PostgreSQL ; jamais sur Neon.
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
const UNITE = '00000000-0000-4000-8000-0000000000a1';
const ids = Array.from(
  { length: 6 },
  (_, i) => `00000000-0000-4000-8000-00000000e00${i + 1}`,
);
const pid = (i: number): string => ids[i] ?? '';
/** Environ 45 Ko de base 64 : de quoi sentir le poids si elle voyageait dans le pull. */
const photo = (lettre: string) =>
  `data:image/webp;base64,${lettre.repeat(60_000 / 2).slice(0, 44_000)}`;

interface Envelope<T> {
  data: T;
}
interface Pull {
  produits: { id: string; imageUrl: string | null }[];
}

describe('Photos des produits hors de /sync/pull (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let autreBoutique = '';

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (identifiant: string): Promise<string> => {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  };
  const pullRaw = (token = admin) =>
    request(server).get('/api/v1/sync/pull').set(auth(token)).expect(200);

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
    const passwordHash = await bcrypt.hash(MOT_DE_PASSE, 4);
    const boutique = await prisma.boutique.create({
      data: { nom: 'Chez Fodé' },
    });
    const autre = await prisma.boutique.create({ data: { nom: 'Voisine' } });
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
        {
          boutiqueId: autre.id,
          nom: 'Voisin',
          identifiant: '622000333',
          passwordHash,
          role: 'ADMIN',
        },
      ],
    });
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId: boutique.id, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.createMany({
      data: ids.map((id, i) => ({
        id,
        boutiqueId: boutique.id,
        unitId: UNITE,
        nom: `Produit ${i + 1}`,
        prixVente: 1_000n,
      })),
    });
    admin = await login('622000111');
    vendeur = await login('622000222');
    autreBoutique = await login('622000333');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('la taille du premier pull ne dépend pas du nombre de photos', async () => {
    const sans = (await pullRaw()).text.length;

    for (const [i, id] of ids.entries()) {
      await prisma.product.update({
        where: { id },
        data: { imageUrl: photo(i % 2 === 0 ? 'A' : 'B') },
      });
    }
    const avec = await pullRaw();
    // 6 photos de ~44 Ko = 264 Ko si elles voyageaient ; on n'attend que 6 petites adresses.
    expect(avec.text.length - sans).toBeLessThan(6 * 120);
    expect(avec.text.length).toBeLessThan(20_000);
    const produits = (avec.body as Envelope<Pull>).data.produits;
    for (const p of produits) {
      expect(p.imageUrl).toMatch(
        new RegExp(`^/api/products/${p.id}/image\\?v=[a-z0-9]+$`),
      );
    }
  });

  it('la liste, le catalogue et la fiche donnent aussi l’adresse, pas les octets', async () => {
    const liste = await request(server)
      .get('/api/v1/products')
      .set(auth(admin))
      .expect(200);
    expect(liste.text.length).toBeLessThan(20_000);
    const catalogue = await request(server)
      .get('/api/v1/products/catalog')
      .set(auth(vendeur))
      .expect(200);
    expect(catalogue.text).not.toContain('data:image');
    const fiche = await request(server)
      .get(`/api/v1/products/${pid(0)}`)
      .set(auth(admin))
      .expect(200);
    expect(fiche.text).not.toContain('data:image');
  });

  it('GET /products/:id/image rend les octets, avec un cache long', async () => {
    const res = await request(server)
      .get(`/api/v1/products/${pid(0)}/image`)
      .set(auth(vendeur))
      .buffer(true)
      .expect(200);
    expect(res.headers['content-type']).toContain('image/webp');
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect((res.body as Buffer).length).toBeGreaterThan(20_000);
  });

  it('l’image exige une session, et reste cloisonnée par boutique : 401 puis 404', async () => {
    await request(server)
      .get(`/api/v1/products/${pid(0)}/image`)
      .expect(401);
    await request(server)
      .get(`/api/v1/products/${pid(0)}/image`)
      .set(auth(autreBoutique))
      .expect(404);
  });

  it('changer la photo change l’adresse (donc le cache se renouvelle)', async () => {
    const avant = ((await pullRaw()).body as Envelope<Pull>).data.produits.find(
      (p) => p.id === pid(0),
    );
    await request(server)
      .patch(`/api/v1/products/${pid(0)}`)
      .set(auth(admin))
      .send({ imageUrl: photo('C') })
      .expect(200);
    const apres = ((await pullRaw()).body as Envelope<Pull>).data.produits.find(
      (p) => p.id === pid(0),
    );
    expect(apres?.imageUrl).not.toBe(avant?.imageUrl);
  });

  it('renvoyer l’adresse reçue (formulaire inchangé) ne touche pas à la photo', async () => {
    const before = await prisma.product.findUnique({ where: { id: pid(1) } });
    const adresse = (
      (await pullRaw()).body as Envelope<Pull>
    ).data.produits.find((p) => p.id === pid(1))?.imageUrl;
    await request(server)
      .patch(`/api/v1/products/${pid(1)}`)
      .set(auth(admin))
      .send({ nom: 'Renommé', imageUrl: adresse })
      .expect(200);
    const after = await prisma.product.findUnique({ where: { id: pid(1) } });
    expect(after?.imageUrl).toBe(before?.imageUrl);
    expect(after?.nom).toBe('Renommé');
  });

  it('une photo hébergée ailleurs (Cloudinary) garde son adresse et redirige', async () => {
    const url = 'https://res.cloudinary.com/demo/image/upload/riz.webp';
    await prisma.product.update({
      where: { id: pid(2) },
      data: { imageUrl: url },
    });
    const p = ((await pullRaw()).body as Envelope<Pull>).data.produits.find(
      (x) => x.id === pid(2),
    );
    expect(p?.imageUrl).toBe(url);
    const res = await request(server)
      .get(`/api/v1/products/${pid(2)}/image`)
      .set(auth(admin))
      .redirects(0)
      .expect(302);
    expect(res.headers.location).toBe(url);
  });

  it('un produit sans photo : 404', async () => {
    await prisma.product.update({
      where: { id: pid(3) },
      data: { imageUrl: null },
    });
    await request(server)
      .get(`/api/v1/products/${pid(3)}/image`)
      .set(auth(admin))
      .expect(404);
  });
});
