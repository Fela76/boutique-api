/**
 * C-06 : code interne, étiquettes PDF et import CSV / Excel, de bout en bout,
 * sur une vraie base PostgreSQL. Jamais sur Neon : la base est vidée au démarrage.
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
import type { Response } from 'superagent';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { isInternalEan13 } from '../src/modules/products/ean13';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildXlsx } from '../src/testing/build-xlsx';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000091';
const VENDEUR_ID = '622000092';
const BOM = String.fromCharCode(0xfeff);

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: {
    statusCode: number;
    code?: string;
    details?: Record<string, unknown>;
  };
}

interface ProductBody {
  id: string;
  codeBarres: string | null;
  codeInterne: boolean;
}

interface Report {
  simulation: boolean;
  lignes: number;
  valides: number;
  importes: number;
  erreurs: { ligne: number; produit: string | null; message: string }[];
}

/** Récupère le corps d'une réponse binaire (PDF) tel quel. */
function binary(
  res: Response,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

const pagesOf = (pdf: Buffer): number =>
  (pdf.toString('latin1').match(/\/Type \/Page(?!s)/g) ?? []).length;

describe('Code interne, étiquettes et import (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const unitId = '00000000-0000-4000-8000-0000000000a1';
  const kgId = '00000000-0000-4000-8000-0000000000a2';
  const p = (n: number) => `00000000-0000-4000-8000-00000000010${n}`;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  const internalCode = (id: string, token = admin) =>
    request(server)
      .post(`/api/v1/products/${id}/internal-code`)
      .set(auth(token));

  const labels = (id: string, query = '', token = admin) =>
    request(server)
      .get(`/api/v1/products/${id}/labels${query}`)
      .set(auth(token))
      .buffer(true)
      .parse(binary);

  const importFile = (file: Buffer, name: string, query = '', token = admin) =>
    request(server)
      .post(`/api/v1/products/import${query}`)
      .set(auth(token))
      .attach('fichier', file, name);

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
    await prisma.unit.createMany({
      data: [
        { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
        { id: kgId, boutiqueId, code: 'KG', nom: 'kg', decimale: true },
      ],
    });
    await prisma.category.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000c1',
        boutiqueId,
        nom: 'Hygiène et beauté',
      },
    });
    await prisma.product.createMany({
      data: [
        { id: p(1), boutiqueId, unitId, nom: 'Eau 1,5 l', prixVente: 4000n },
        { id: p(2), boutiqueId, unitId, nom: 'Savon Lux', prixVente: 2500n },
        {
          id: p(3),
          boutiqueId,
          unitId,
          nom: 'Riz 25 kg',
          prixVente: 250000n,
          codeBarres: '6000000000003',
        },
        { id: p(4), boutiqueId, unitId, nom: 'Pain', prixVente: 500n },
        { id: p(5), boutiqueId, unitId, nom: 'Lait', prixVente: 3000n },
      ],
    });
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('code interne (PRD-03)', () => {
    it("donne un EAN-13 interne valide, et le vendeur n'y a pas droit", async () => {
      await internalCode(p(1), vendeur).expect(403);

      const res = await internalCode(p(1)).expect(200);
      const product = (res.body as Envelope<ProductBody>).data;

      expect(product.codeInterne).toBe(true);
      expect(isInternalEan13(product.codeBarres ?? '')).toBe(true);
      expect(product.codeBarres).toBe('2000000000015');
    });

    it('attribue des numéros qui se suivent, jamais deux fois le même', async () => {
      const res = await internalCode(p(2)).expect(200);

      expect((res.body as Envelope<ProductBody>).data.codeBarres).toBe(
        '2000000000022',
      );
    });

    it('deux demandes en même temps reçoivent des codes différents', async () => {
      const [a, b] = await Promise.all([
        internalCode(p(4)),
        internalCode(p(5)),
      ]);
      const codes = [a, b].map(
        (r) => (r.body as Envelope<ProductBody>).data.codeBarres,
      );

      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(new Set(codes).size).toBe(2);
      expect(codes.every((code) => isInternalEan13(code ?? ''))).toBe(true);
    });

    it("n'écrase jamais un code existant", async () => {
      const own = await internalCode(p(1)).expect(409);
      expect((own.body as Envelope<null>).error?.statusCode).toBe(409);
      await internalCode(p(3)).expect(409);

      const unchanged = await prisma.product.findFirstOrThrow({
        where: { id: p(3) },
      });
      expect(unchanged.codeBarres).toBe('6000000000003');
    });

    it('un produit désactivé garde son numéro : le suivant ne le reprend pas', async () => {
      await prisma.product.update({
        where: { id: p(2) },
        data: { actif: false },
      });
      const created = await prisma.product.create({
        data: { id: p(6), boutiqueId, unitId, nom: 'Beurre', prixVente: 1000n },
      });

      const res = await internalCode(created.id).expect(200);

      expect((res.body as Envelope<ProductBody>).data.codeBarres).not.toBe(
        '2000000000022',
      );
    });

    it('produit inconnu : 404 ; identifiant invalide : 400', async () => {
      await internalCode('00000000-0000-4000-8000-00000000ffff').expect(404);
      await internalCode('pas-un-uuid').expect(400);
    });

    it('modifier le code à la main lève le drapeau « code interne »', async () => {
      await request(server)
        .patch(`/api/v1/products/${p(5)}`)
        .set(auth(admin))
        .send({ codeBarres: '6009876543210' })
        .expect(200);

      const product = await prisma.product.findFirstOrThrow({
        where: { id: p(5) },
      });
      expect(product.codeInterne).toBe(false);
    });
  });

  describe('étiquettes PDF (PRD-04)', () => {
    it('produit un PDF A4 de 24 étiquettes par défaut', async () => {
      const res = await labels(p(1)).expect(200);
      const pdf = res.body as Buffer;

      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toContain(
        'etiquettes-eau-1-5-l.pdf',
      );
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pagesOf(pdf)).toBe(1);
    });

    it('ajoute une page au-delà de 24 étiquettes', async () => {
      const res = await labels(p(1), '?copies=25').expect(200);

      expect(pagesOf(res.body as Buffer)).toBe(2);
    });

    it("imprime aussi un code qui n'est pas un EAN-13", async () => {
      const res = await labels(p(3), '?copies=1').expect(200);

      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it("refuse un produit sans code-barres, en disant d'en générer un", async () => {
      const bare = await prisma.product.create({
        data: {
          id: p(7),
          boutiqueId,
          unitId,
          nom: 'Sans code',
          prixVente: 100n,
        },
      });

      const res = await request(server)
        .get(`/api/v1/products/${bare.id}/labels`)
        .set(auth(admin))
        .expect(422);

      expect(JSON.stringify(res.body)).toContain('code interne');
    });

    it('étiquette un conditionnement avec son propre code', async () => {
      const packagingId = '00000000-0000-4000-8000-0000000000e1';
      await prisma.productPackaging.create({
        data: {
          id: packagingId,
          boutiqueId,
          productId: p(1),
          nom: 'Carton',
          quantiteBase: 6,
          prixVente: 22000n,
          codeBarres: '6009999999990',
        },
      });

      const res = await labels(
        p(1),
        `?packagingId=${packagingId}&copies=2`,
      ).expect(200);

      expect(res.headers['content-disposition']).toContain('carton');
      await labels(
        p(1),
        '?packagingId=00000000-0000-4000-8000-00000000ffff',
      ).expect(404);
    });

    it('réservé à l’admin, et valide les paramètres', async () => {
      await labels(p(1), '', vendeur).expect(403);
      await labels(p(1), '?copies=0').expect(400);
      await labels(p(1), '?copies=241').expect(400);
      await labels(p(1), '?copies=abc').expect(400);
      await labels('00000000-0000-4000-8000-00000000ffff').expect(404);
    });
  });

  describe('import CSV et Excel (PRD-07)', () => {
    const csv = (text: string) => Buffer.from(text, 'utf8');
    const header =
      "Nom;Unité;Prix minimum;Prix d'achat;Catégorie;Seuil d'alerte;Date de péremption;Code-barres";

    it('fournit un modèle CSV à télécharger', async () => {
      const res = await request(server)
        .get('/api/v1/products/import/template')
        .set(auth(admin))
        .expect(200);

      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain(
        'modele-import-produits.csv',
      );
      expect(res.text.startsWith(BOM)).toBe(true);
      expect(res.text).toContain("Prix d'achat");
    });

    it('le vendeur ne peut ni importer ni télécharger le modèle', async () => {
      await request(server)
        .get('/api/v1/products/import/template')
        .set(auth(vendeur))
        .expect(403);
      await importFile(
        csv(`${header}\nA;pièce;1`),
        'x.csv',
        '',
        vendeur,
      ).expect(403);
    });

    const goodRows = [
      header,
      'Lait en poudre;pièce;8000;6000;Hygiène et beauté;5;31/03/2027;6007770000001',
      'Sucre en vrac;kg;9000;7000;;2,5;;',
      'Ligne cassée;planche;abc;;;;;',
      'Doublon de code;pièce;1000;;;;;6007770000001',
      'Code déjà pris;pièce;1000;;;;;6000000000003',
    ].join('\r\n');

    it('en simulation : rapporte tout, enregistre rien', async () => {
      const before = await prisma.product.count();

      const res = await importFile(
        csv(goodRows),
        'produits.csv',
        '?simulation=true',
      ).expect(200);
      const report = (res.body as Envelope<Report>).data;

      expect(report).toMatchObject({
        simulation: true,
        lignes: 5,
        valides: 2,
        importes: 0,
      });
      expect(report.erreurs.map((e) => e.ligne)).toEqual([4, 5, 6]);
      expect(report.erreurs[2]?.message).toContain('« Riz 25 kg »');
      expect(await prisma.product.count()).toBe(before);
    });

    it('importe les lignes valides, avec leur historique de prix, et liste les autres', async () => {
      const res = await importFile(csv(goodRows), 'produits.csv').expect(200);
      const report = (res.body as Envelope<Report>).data;

      expect(report).toMatchObject({
        simulation: false,
        valides: 2,
        importes: 2,
      });
      expect(report.erreurs).toHaveLength(3);

      const milk = await prisma.product.findFirstOrThrow({
        where: { nom: 'Lait en poudre' },
      });
      expect(milk).toMatchObject({
        unitId,
        prixVente: null,
        prixMin: 8000n,
        prixGros: null,
        prixMinGros: null,
        prixAchat: 6000n,
        codeBarres: '6007770000001',
        categoryId: '00000000-0000-4000-8000-0000000000c1',
      });
      expect(milk.seuilAlerte.toString()).toBe('5');
      expect(milk.datePeremption?.toISOString().slice(0, 10)).toBe(
        '2027-03-31',
      );

      const sugar = await prisma.product.findFirstOrThrow({
        where: { nom: 'Sucre en vrac' },
      });
      expect(sugar.unitId).toBe(kgId);
      expect(sugar.seuilAlerte.toString()).toBe('2.5');
      expect(
        await prisma.productPriceHistory.count({
          where: { productId: { in: [milk.id, sugar.id] } },
        }),
      ).toBe(2);
      expect(
        await prisma.product.count({ where: { nom: 'Ligne cassée' } }),
      ).toBe(0);
    });

    it('un second import du même fichier refuse les codes désormais pris', async () => {
      const res = await importFile(
        csv(goodRows),
        'produits.csv',
        '?simulation=true',
      ).expect(200);
      const report = (res.body as Envelope<Report>).data;

      expect(report.valides).toBe(1);
      expect(report.erreurs.find((e) => e.ligne === 2)?.message).toContain(
        '« Lait en poudre »',
      );
    });

    it('lit un fichier Excel (.xlsx), nombres et textes', async () => {
      const xlsx = buildXlsx([
        ['Nom', 'Unité', 'Prix minimum', 'Code-barres'],
        ['Thé vert', 'pièce', 1500, 6008880000001],
        ['Thé noir', 'pièce', 1600, null],
      ]);

      const res = await importFile(xlsx, 'produits.xlsx').expect(200);

      expect((res.body as Envelope<Report>).data).toMatchObject({
        valides: 2,
        importes: 2,
      });
      const tea = await prisma.product.findFirstOrThrow({
        where: { nom: 'Thé vert' },
      });
      expect(tea.codeBarres).toBe('6008880000001');
    });

    it('refuse un fichier illisible ou sans les colonnes obligatoires, sans rien enregistrer', async () => {
      const before = await prisma.product.count();

      const noColumns = await importFile(
        csv('Nom;Catégorie\nEau;Boissons'),
        'x.csv',
      ).expect(400);
      expect(JSON.stringify(noColumns.body)).toContain(
        'Colonne obligatoire manquante',
      );

      await importFile(Buffer.alloc(0), 'vide.csv').expect(400);
      await importFile(
        Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]),
        'vieux.xls',
      ).expect(400);
      await request(server)
        .post('/api/v1/products/import')
        .set(auth(admin))
        .expect(400);
      expect(await prisma.product.count()).toBe(before);
    });

    it('refuse un fichier trop gros', async () => {
      const big = Buffer.alloc(2 * 1024 * 1024 + 10, 'a');

      await importFile(big, 'gros.csv').expect(413);
    });
  });
});
