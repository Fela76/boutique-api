/**
 * C-04 : conditionnements d'un produit, de bout en bout, sur une vraie base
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

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000077';
const VENDEUR_ID = '622000088';
const EAU = '00000000-0000-4000-8000-0000000000f1';
const SAVON = '00000000-0000-4000-8000-0000000000f2';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: {
    statusCode: number;
    code?: string;
    details?: Record<string, unknown>;
  };
}

interface PackagingBody {
  id: string;
  nom: string;
  quantiteBase: number;
  prixVente: number | null;
  prixParUnite: number | null;
  codeBarres: string | null;
}

describe('Conditionnements (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const url = (productId = EAU) => `/api/v1/products/${productId}/packagings`;
  const put = (conditionnements: unknown[], productId = EAU) =>
    request(server)
      .put(url(productId))
      .set(auth(admin))
      .send({ conditionnements });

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
    const boutiqueId = boutique.id;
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
    const unitId = '00000000-0000-4000-8000-0000000000a1';
    await prisma.unit.create({
      data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.createMany({
      data: [
        {
          id: EAU,
          boutiqueId,
          unitId,
          nom: 'Eau 1,5 l',
          prixVente: 2500n,
          codeBarres: '6000000000001',
        },
        {
          id: SAVON,
          boutiqueId,
          unitId,
          nom: 'Savon Lux',
          prixVente: 1500n,
          codeBarres: '6000000000002',
        },
      ],
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse sans jeton ; le vendeur lit mais ne remplace pas', async () => {
    await request(server).get(url()).expect(401);
    await request(server).get(url()).set(auth(vendeur)).expect(200);
    await request(server)
      .put(url())
      .set(auth(vendeur))
      .send({ conditionnements: [] })
      .expect(403);
  });

  it('crée carton et pack, avec le prix par pièce qui en découle, du plus petit au plus grand', async () => {
    const res = await put([
      {
        nom: 'Carton',
        quantiteBase: 24,
        prixVente: 58000,
        codeBarres: '6009999999990',
      },
      { nom: 'Pack', quantiteBase: 6 },
    ]).expect(200);
    const list = (res.body as Envelope<PackagingBody[]>).data;

    expect(
      list.map((p) => [p.nom, p.quantiteBase, p.prixVente, p.prixParUnite]),
    ).toEqual([
      ['Pack', 6, null, null],
      ['Carton', 24, 58000, 2417],
    ]);

    const read = await request(server)
      .get(url())
      .set(auth(vendeur))
      .expect(200);
    expect((read.body as Envelope<PackagingBody[]>).data).toEqual(list);
  });

  it('le code du carton retrouve le produit au scan', async () => {
    const res = await request(server)
      .get('/api/v1/products/by-barcode/6009999999990')
      .set(auth(vendeur))
      .expect(200);
    const data = (
      res.body as Envelope<{
        produit: { id: string };
        conditionnement: { nom: string; quantiteBase: number };
      }>
    ).data;
    expect(data.produit.id).toBe(EAU);
    expect(data.conditionnement).toMatchObject({
      nom: 'Carton',
      quantiteBase: 24,
    });
  });

  it('RG-21 : refuse une quantité qui n’est pas un entier supérieur à 1', async () => {
    for (const quantiteBase of [1, 0, -6, 2.5]) {
      const res = await put([{ nom: 'Carton', quantiteBase }]).expect(422);
      expect((res.body as Envelope<null>).error?.code).toBe(
        'PACKAGING_INVALID_QUANTITY',
      );
    }
  });

  it('refuse deux noms ou deux codes identiques dans la même liste', async () => {
    const names = await put([
      { nom: 'Carton', quantiteBase: 24 },
      { nom: 'CARTON', quantiteBase: 12 },
    ]).expect(409);
    expect((names.body as Envelope<null>).error?.code).toBe(
      'NAME_ALREADY_USED',
    );

    const codes = await put([
      { nom: 'A', quantiteBase: 6, codeBarres: '777' },
      { nom: 'B', quantiteBase: 12, codeBarres: '777' },
    ]).expect(409);
    expect((codes.body as Envelope<null>).error?.code).toBe(
      'BARCODE_ALREADY_USED',
    );
  });

  it('RG-15 : refuse le code d’un autre produit, ou le sien', async () => {
    const other = await put([
      { nom: 'Carton', quantiteBase: 24, codeBarres: '6000000000002' },
    ]).expect(409);
    const body = other.body as Envelope<null>;
    expect(body.error?.code).toBe('BARCODE_ALREADY_USED');
    expect(body.error?.details).toEqual({ productId: SAVON });

    await put([
      { nom: 'Carton', quantiteBase: 24, codeBarres: '6000000000001' },
    ]).expect(409);

    // Le code d'un conditionnement d'un autre produit est aussi pris.
    await put(
      [{ nom: 'Carton', quantiteBase: 12, codeBarres: '6009999999990' }],
      SAVON,
    ).expect(409);
  });

  it('une requête refusée ne change rien', async () => {
    const res = await request(server).get(url()).set(auth(admin)).expect(200);
    expect(
      (res.body as Envelope<PackagingBody[]>).data.map((p) => p.nom),
    ).toEqual(['Pack', 'Carton']);
  });

  it('remplace la liste : renomme par identifiant, désactive le reste, libère le code', async () => {
    const before = (
      await request(server).get(url()).set(auth(admin)).expect(200)
    ).body as Envelope<PackagingBody[]>;
    const carton = before.data.find((p) => p.nom === 'Carton');

    const res = await put([
      {
        id: carton?.id,
        nom: 'Grand carton',
        quantiteBase: 24,
        prixVente: 60000,
      },
    ]).expect(200);
    const list = (res.body as Envelope<PackagingBody[]>).data;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: carton?.id,
      nom: 'Grand carton',
      prixVente: 60000,
    });

    // Rien ne s'efface : le pack est désactivé, le code du carton est libéré.
    const rows = await prisma.productPackaging.findMany({
      where: { productId: EAU },
    });
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.nom === 'Pack')?.actif).toBe(false);
    expect(rows.find((r) => r.nom === 'Grand carton')?.codeBarres).toBeNull();

    // Le code libéré peut maintenant servir à un autre produit.
    await put(
      [{ nom: 'Carton', quantiteBase: 12, codeBarres: '6009999999990' }],
      SAVON,
    ).expect(200);
  });

  it('réactive un conditionnement désactivé qui revient dans la liste', async () => {
    const res = await put([
      { nom: 'Grand carton', quantiteBase: 24 },
      { nom: 'pack', quantiteBase: 4 },
    ]).expect(200);
    const list = (res.body as Envelope<PackagingBody[]>).data;

    expect(list.map((p) => [p.nom, p.quantiteBase])).toEqual([
      ['pack', 4],
      ['Grand carton', 24],
    ]);
    expect(
      await prisma.productPackaging.count({ where: { productId: EAU } }),
    ).toBe(2);
  });

  it('valide les entrées', async () => {
    await request(server).put(url()).set(auth(admin)).send({}).expect(400);
    await request(server)
      .put(url())
      .set(auth(admin))
      .send({ conditionnements: [{ quantiteBase: 6 }] })
      .expect(400);
    await request(server)
      .put(url())
      .set(auth(admin))
      .send({
        conditionnements: [{ nom: 'X', quantiteBase: 6, champInconnu: 1 }],
      })
      .expect(400);
    await put(
      Array.from({ length: 11 }, (_, i) => ({
        nom: `C${i}`,
        quantiteBase: i + 2,
      })),
    ).expect(400);
    await put([
      { id: '00000000-0000-4000-8000-00000000ffff', nom: 'X', quantiteBase: 6 },
    ]).expect(400);
    await request(server)
      .put(url('00000000-0000-4000-8000-00000000ffff'))
      .set(auth(admin))
      .send({ conditionnements: [] })
      .expect(404);
    await request(server)
      .put('/api/v1/products/pas-un-uuid/packagings')
      .set(auth(admin))
      .send({ conditionnements: [] })
      .expect(400);
  });
});
