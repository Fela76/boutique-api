/**
 * S-04 : « À commander » et le compteur du résumé du stock, de bout en bout, sur une
 * vraie base PostgreSQL. Jamais sur Neon ni sur la base de développement : la base
 * est vidée au démarrage.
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

interface Line {
  productId: string;
  nom: string;
  stock: number;
  seuilAlerte: number;
  etat: string;
  proposition: {
    quantite: number;
    conditionnement: { nom: string; quantiteBase: number } | null;
    quantiteBase: number;
  };
  cout: number | null;
}

interface Group {
  fournisseurId: string | null;
  fournisseur: string | null;
  produits: number;
  total: number;
  lignes: Line[];
}

interface Reorder {
  produits: number;
  total: number;
  groupes: Group[];
}

describe('À commander (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: StockLedger;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const DIALLO = '00000000-0000-4000-8000-000000000801';
  const CAMARA = '00000000-0000-4000-8000-000000000802';
  const VOISIN_FOURNISSEUR = '00000000-0000-4000-8000-000000000803';
  const id = (n: number) =>
    `00000000-0000-4000-8000-0000000009${String(n).padStart(2, '0')}`;
  const [SAVON, EAU, SUCRE, LAIT, RIZ, OK, ANCIEN, VOISIN] = [
    id(1),
    id(2),
    id(3),
    id(4),
    id(5),
    id(6),
    id(7),
    id(8),
  ];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1/stock${path}`).set(auth(token));
  const reorder = async (query = ''): Promise<Reorder> =>
    ((await get(`/reorder${query}`).expect(200)).body as Envelope<Reorder>)
      .data;

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  function move(productId: string, quantite: number) {
    return prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId,
        productId,
        type: quantite > 0 ? 'RECEPTION' : 'CORRECTION',
        ...(quantite < 0 ? { motif: 'COMPTAGE' as const } : {}),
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
        { id: autreUnit, boutiqueId: autre.id, code: 'PIECE', nom: 'pièce' },
      ],
    });
    await prisma.supplier.createMany({
      data: [
        { id: DIALLO, boutiqueId, nom: 'Grossiste Diallo' },
        { id: CAMARA, boutiqueId, nom: 'Camara et fils' },
        {
          id: VOISIN_FOURNISSEUR,
          boutiqueId: autre.id,
          nom: 'Fournisseur voisin',
        },
      ],
    });

    const product = (
      pid: string,
      nom: string,
      extra: Record<string, unknown> = {},
    ) =>
      prisma.product.create({
        data: {
          id: pid,
          boutiqueId,
          unitId,
          nom,
          prixVente: 2000n,
          coutRevient: 1000n,
          seuilAlerte: 10,
          ...extra,
        },
      });
    await product(SAVON, 'Savon Lux', { supplierId: DIALLO }); // stock 3
    await product(EAU, 'Eau 1,5 l', { supplierId: DIALLO, coutRevient: 400n }); // stock 10 (au seuil)
    await product(SUCRE, 'Sucre', { supplierId: CAMARA, coutRevient: 800n }); // épuisé
    await product(LAIT, 'Lait en poudre', { coutRevient: 2000n }); // négatif, sans fournisseur
    await product(RIZ, 'Riz', { coutRevient: 0n }); // coût inconnu
    await product(OK, 'Produit bien garni', { supplierId: DIALLO }); // stock 50
    await product(ANCIEN, 'Ancien produit', {
      actif: false,
      supplierId: DIALLO,
    }); // désactivé
    await prisma.product.create({
      data: {
        id: VOISIN,
        boutiqueId: autre.id,
        unitId: autreUnit,
        nom: 'Produit voisin',
        prixVente: 1000n,
        coutRevient: 100n,
        seuilAlerte: 10,
      },
    });
    await prisma.productPackaging.createMany({
      data: [
        {
          id: '00000000-0000-4000-8000-0000000004a1',
          boutiqueId,
          productId: SAVON,
          nom: 'Pack',
          quantiteBase: 6,
        },
        {
          id: '00000000-0000-4000-8000-0000000004a2',
          boutiqueId,
          productId: SAVON,
          nom: 'Carton',
          quantiteBase: 24,
        },
        {
          id: '00000000-0000-4000-8000-0000000004a3',
          boutiqueId,
          productId: SUCRE,
          nom: 'Sac',
          quantiteBase: 25,
          actif: false,
        },
      ],
    });

    await move(SAVON, 3);
    await move(EAU, 10);
    await move(LAIT, -4);
    await move(RIZ, 2);
    await move(OK, 50);
    await move(ANCIEN, 1);

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session, puis stock.read : le vendeur n’y a pas droit', async () => {
    await request(server).get('/api/v1/stock/reorder').expect(401);
    await get('/reorder', vendeur).expect(403);
  });

  it('liste les produits actifs au seuil ou en dessous, jamais les autres', async () => {
    const result = await reorder();

    const names = result.groupes
      .flatMap((g) => g.lignes.map((l) => l.nom))
      .sort();
    expect(names).toEqual(
      ['Eau 1,5 l', 'Lait en poudre', 'Riz', 'Savon Lux', 'Sucre'].sort(),
    );
    expect(result.produits).toBe(5);
  });

  it('groupe par fournisseur principal : alphabétique, « sans fournisseur » en dernier', async () => {
    const result = await reorder();

    expect(
      result.groupes.map((g) => [g.fournisseur, g.fournisseurId, g.produits]),
    ).toEqual([
      ['Camara et fils', CAMARA, 1],
      ['Grossiste Diallo', DIALLO, 2],
      [null, null, 2],
    ]);
  });

  it('propose en cartons entiers : le plus grand conditionnement actif', async () => {
    const result = await reorder(`?supplierId=${DIALLO}`);
    const savon = result.groupes[0]?.lignes.find((l) => l.productId === SAVON);

    // Seuil 10, stock 3 : 17 à remonter ; le carton de 24 (pas le pack de 6) suffit.
    expect(savon).toMatchObject({
      stock: 3,
      etat: 'FAIBLE',
      proposition: {
        quantite: 1,
        conditionnement: { nom: 'Carton', quantiteBase: 24 },
        quantiteBase: 24,
      },
      cout: 24000,
    });
  });

  it('au seuil exact : à commander ; sans conditionnement actif : à l’unité', async () => {
    const result = await reorder(`?supplierId=${DIALLO}`);
    const eau = result.groupes[0]?.lignes.find((l) => l.productId === EAU);

    // Seuil 10, stock 10 : « faible » au seuil. Besoin 10 pour atteindre 20.
    expect(eau).toMatchObject({
      etat: 'FAIBLE',
      proposition: { quantite: 10, conditionnement: null, quantiteBase: 10 },
      cout: 4000,
    });
    const sucre = (await reorder(`?supplierId=${CAMARA}`)).groupes[0]
      ?.lignes[0];
    expect(sucre).toMatchObject({
      etat: 'EPUISE',
      proposition: { quantite: 20, conditionnement: null },
    });
  });

  it('un stock négatif se rattrape ; un coût inconnu n’a pas de coût estimé', async () => {
    const result = await reorder('?sansFournisseur=true');
    const [lait, riz] = [
      result.groupes[0]?.lignes.find((l) => l.productId === LAIT),
      result.groupes[0]?.lignes.find((l) => l.productId === RIZ),
    ];

    expect(lait).toMatchObject({
      etat: 'NEGATIF',
      proposition: { quantiteBase: 24 },
      cout: 48000,
    });
    expect(riz?.cout).toBeNull();
    expect(result.groupes[0]?.total).toBe(48000);
  });

  it('dans un groupe, le plus urgent d’abord', async () => {
    const lines = (await reorder('?sansFournisseur=true')).groupes[0]?.lignes;

    expect(lines?.map((l) => l.productId)).toEqual([LAIT, RIZ]);
  });

  it('additionne le coût par groupe et au total', async () => {
    const result = await reorder();

    expect(result.groupes.map((g) => g.total)).toEqual([16000, 28000, 48000]);
    expect(result.total).toBe(16000 + 28000 + 48000);
  });

  it('filtre par recherche (produit ou fournisseur) et par fournisseur', async () => {
    const byProduct = await reorder('?search=savon');
    expect(
      byProduct.groupes.flatMap((g) => g.lignes).map((l) => l.nom),
    ).toEqual(['Savon Lux']);

    const bySupplier = await reorder('?search=camara');
    expect(bySupplier.groupes.map((g) => g.fournisseur)).toEqual([
      'Camara et fils',
    ]);

    expect((await reorder(`?supplierId=${CAMARA}`)).produits).toBe(1);
    expect((await reorder('?sansFournisseur=true')).produits).toBe(2);
  });

  it('refuse un fournisseur mal écrit : 400', async () => {
    await get('/reorder?supplierId=pas-un-uuid').expect(400);
  });

  it('un produit d’une autre boutique n’apparaît jamais', async () => {
    const result = await reorder();

    expect(
      result.groupes
        .flatMap((g) => g.lignes)
        .some((l) => l.productId === VOISIN),
    ).toBe(false);
  });

  it('le résumé du stock compte les produits à commander', async () => {
    const res = await get('/summary').expect(200);
    const summary = (
      res.body as Envelope<{
        aCommander: number;
        etats: Record<string, number>;
      }>
    ).data;

    expect(summary.aCommander).toBe(5);
    expect(summary.aCommander).toBe(
      (summary.etats.faible ?? 0) +
        (summary.etats.epuise ?? 0) +
        (summary.etats.negatif ?? 0),
    );
  });

  it('une réception qui remonte le stock retire le produit de la liste', async () => {
    await move(SAVON, 40);

    const result = await reorder();

    expect(
      result.groupes
        .flatMap((g) => g.lignes)
        .some((l) => l.productId === SAVON),
    ).toBe(false);
    expect(result.produits).toBe(4);
  });
});
