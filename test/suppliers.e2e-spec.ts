/**
 * S-06 : les fournisseurs et leur dette, de bout en bout, sur une vraie base
 * PostgreSQL. Jamais sur Neon ni sur la base de développement : la base est vidée
 * au démarrage.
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
const ADMIN_ID = '622000111';
const VENDEUR_ID = '622000222';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: { page: number; limit: number; total: number; totalPages: number };
}

interface Supplier {
  id: string;
  nom: string;
  contact: string | null;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  email: string | null;
  actif: boolean;
  dette: number;
  achats: number;
}

describe('Fournisseurs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  let adminUserId = '';
  let autreBoutiqueId = '';
  const id = (n: number) =>
    `00000000-0000-4000-8000-0000000c${String(n).padStart(4, '0')}`;
  const [DIALLO, CAMARA, BAH, SANS_ACHAT, VOISIN] = [1, 2, 3, 4, 5].map(id) as [
    string,
    string,
    string,
    string,
    string,
  ];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, token = admin) =>
    request(server).get(`/api/v1/suppliers${path}`).set(auth(token));
  const post = (body: object, token = admin) =>
    request(server).post('/api/v1/suppliers').set(auth(token)).send(body);
  const patch = (supplierId: string, body: object, token = admin) =>
    request(server)
      .patch(`/api/v1/suppliers/${supplierId}`)
      .set(auth(token))
      .send(body);
  const list = async (query = ''): Promise<Envelope<Supplier[]>> =>
    (await get(query).expect(200)).body as Envelope<Supplier[]>;

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
  }

  let purchaseCount = 0;
  async function purchase(
    supplierId: string | null,
    total: number,
    boutique = boutiqueId,
  ): Promise<string> {
    purchaseCount += 1;
    const purchaseId = id(100 + purchaseCount);
    await prisma.purchase.create({
      data: {
        id: purchaseId,
        boutiqueId: boutique,
        numero: `ACH-${String(purchaseCount).padStart(4, '0')}`,
        supplierId,
        date: new Date(),
        totalMarchandise: BigInt(total),
        userId: adminUserId,
        occurredAt: new Date(),
      },
    });
    return purchaseId;
  }

  let paymentCount = 0;
  async function pay(
    amount: number,
    link: { supplierId?: string; purchaseId?: string },
  ): Promise<void> {
    paymentCount += 1;
    await prisma.supplierPayment.create({
      data: {
        id: id(500 + paymentCount),
        boutiqueId,
        supplierId: link.supplierId ?? null,
        purchaseId: link.purchaseId ?? null,
        montant: BigInt(amount),
        moyen: 'ESPECES',
        userId: adminUserId,
        occurredAt: new Date(),
      },
    });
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
    adminUserId = (
      await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: ADMIN_ID },
      })
    ).id;
    await prisma.supplier.createMany({
      data: [
        {
          id: DIALLO,
          boutiqueId,
          nom: 'Grossiste Diallo',
          contact: 'Mamadou',
          telephone: '622 00 00 00',
          quartier: 'Madina',
        },
        {
          id: CAMARA,
          boutiqueId,
          nom: 'Camara et fils',
          telephone: '+224 628 11 22 33',
          quartier: 'Kaloum',
        },
        { id: BAH, boutiqueId, nom: 'Bah Distribution', actif: false },
        { id: SANS_ACHAT, boutiqueId, nom: 'Zéro achat' },
        { id: VOISIN, boutiqueId: autre.id, nom: 'Fournisseur voisin' },
      ],
    });

    // Diallo : 2 achats (100 000 + 50 000), payés 30 000 à l'achat puis 20 000 en direct : doit 100 000.
    const d1 = await purchase(DIALLO, 100_000);
    await purchase(DIALLO, 50_000);
    await pay(30_000, { purchaseId: d1 });
    await pay(20_000, { supplierId: DIALLO });
    // Camara : un achat de 80 000 entièrement payé : ne doit rien.
    const c1 = await purchase(CAMARA, 80_000);
    await pay(80_000, { supplierId: CAMARA, purchaseId: c1 });
    // Bah (désactivé) : doit encore 40 000.
    await purchase(BAH, 40_000);
    // Un achat du voisin ne compte pas chez nous.
    await purchase(VOISIN, 999_999, autre.id);

    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('exige une session, puis suppliers.manage : le vendeur n’y a pas droit', async () => {
    await request(server).get('/api/v1/suppliers').expect(401);
    await get('', vendeur).expect(403);
    await get('/summary', vendeur).expect(403);
    await get(`/${DIALLO}`, vendeur).expect(403);
    await post({ nom: 'Test' }, vendeur).expect(403);
    await patch(DIALLO, { actif: false }, vendeur).expect(403);
  });

  describe('la dette', () => {
    it('= marchandise des achats − paiements (liés à l’achat ou au fournisseur)', async () => {
      const body = await list('?limit=100');
      const byName = (nom: string) => body.data.find((s) => s.nom === nom);

      expect(byName('Grossiste Diallo')).toMatchObject({
        dette: 100_000,
        achats: 2,
      });
      expect(byName('Camara et fils')).toMatchObject({ dette: 0, achats: 1 });
      expect(byName('Bah Distribution')).toMatchObject({
        dette: 40_000,
        achats: 1,
      });
      expect(byName('Zéro achat')).toMatchObject({ dette: 0, achats: 0 });
    });

    it('un paiement lié seulement à l’achat compte pour le fournisseur de cet achat', async () => {
      const diallo = (await get(`/${DIALLO}`).expect(200))
        .body as Envelope<Supplier>;

      // 150 000 d'achats − 30 000 (lié à l'achat seul) − 20 000 (lié au fournisseur).
      expect(diallo.data.dette).toBe(100_000);
    });

    it('jamais négative : un trop-payé s’affiche 0', async () => {
      await pay(500_000, { supplierId: SANS_ACHAT });

      expect(
        (await get(`/${SANS_ACHAT}`).expect(200)).body as Envelope<Supplier>,
      ).toMatchObject({
        data: { dette: 0 },
      });
      await prisma.supplierPayment.deleteMany({
        where: { supplierId: SANS_ACHAT },
      });
    });

    it('le résumé additionne ce qu’on doit à tous, désactivés compris', async () => {
      const res = await get('/summary').expect(200);

      expect(
        (res.body as Envelope<{ totalDette: number; avecDette: number }>).data,
      ).toEqual({
        totalDette: 140_000,
        avecDette: 2,
      });
    });
  });

  describe('GET /suppliers', () => {
    const names = async (query: string) =>
      (await list(query)).data.map((s) => s.nom);

    it('liste ceux de la boutique, par nom', async () => {
      expect(await names('?limit=100')).toEqual([
        'Bah Distribution',
        'Camara et fils',
        'Grossiste Diallo',
        'Zéro achat',
      ]);
    });

    it('filtre « avec dette », trie par dette décroissante', async () => {
      expect(
        await names('?avecDette=true&sortBy=dette&sortOrder=desc'),
      ).toEqual(['Grossiste Diallo', 'Bah Distribution']);
      expect((await list('?avecDette=true')).meta?.total).toBe(2);
    });

    it('filtre par statut', async () => {
      expect(await names('?actif=false')).toEqual(['Bah Distribution']);
      expect(await names('?actif=true&limit=100')).not.toContain(
        'Bah Distribution',
      );
    });

    it('cherche par nom, contact, quartier, et par téléphone quel que soit le format', async () => {
      expect(await names('?search=diallo')).toEqual(['Grossiste Diallo']);
      expect(await names('?search=mamadou')).toEqual(['Grossiste Diallo']);
      expect(await names('?search=kaloum')).toEqual(['Camara et fils']);
      expect(await names('?search=62200000')).toEqual(['Grossiste Diallo']);
      expect(await names('?search=628112233')).toEqual(['Camara et fils']);
      expect(await names('?search=%25')).toEqual([]);
    });

    it('pagine sans doublon et compte le total', async () => {
      const first = await list('?limit=2&page=1');
      const second = await list('?limit=2&page=2');

      expect(first.meta?.total).toBe(4);
      expect(
        new Set([...first.data, ...second.data].map((s) => s.id)).size,
      ).toBe(4);
    });

    it('refuse un tri ou un filtre mal écrits : 400', async () => {
      await get('?sortBy=prix').expect(400);
      await get('?avecDette=peutetre').expect(400);
    });

    it('n’affiche jamais les fournisseurs d’une autre boutique', async () => {
      expect((await list('?limit=100')).data.some((s) => s.id === VOISIN)).toBe(
        false,
      );
      await get(`/${VOISIN}`).expect(404);
    });
  });

  describe('GET /suppliers/:id', () => {
    it('donne la fiche complète', async () => {
      const res = await get(`/${DIALLO}`).expect(200);

      expect((res.body as Envelope<Supplier>).data).toMatchObject({
        id: DIALLO,
        nom: 'Grossiste Diallo',
        contact: 'Mamadou',
        telephone: '622 00 00 00',
        quartier: 'Madina',
        adresse: null,
        email: null,
        actif: true,
      });
    });

    it('inconnu : 404 ; mal écrit : 400 ; « summary » n’est pas pris pour un identifiant', async () => {
      await get('/00000000-0000-4000-8000-0000000fffff').expect(404);
      await get('/pas-un-uuid').expect(400);
      await get('/summary').expect(200);
    });
  });

  describe('POST /suppliers', () => {
    it('crée une fiche avec le seul nom obligatoire ; la dette part de zéro', async () => {
      const res = await post({ nom: '  Marché de Madina ' }).expect(201);

      expect((res.body as Envelope<Supplier>).data).toMatchObject({
        nom: 'Marché de Madina',
        contact: null,
        telephone: null,
        actif: true,
        dette: 0,
        achats: 0,
      });
    });

    it('garde tous les champs, les vides deviennent « pas de valeur »', async () => {
      const res = await post({
        nom: 'Complet SARL',
        contact: 'Fatou',
        telephone: ' 621 11 11 11 ',
        quartier: '',
        adresse: 'Route du Niger',
        email: 'contact@complet.gn',
      }).expect(201);

      expect((res.body as Envelope<Supplier>).data).toMatchObject({
        contact: 'Fatou',
        telephone: '621 11 11 11',
        quartier: null,
        adresse: 'Route du Niger',
        email: 'contact@complet.gn',
      });
    });

    it('un téléphone déjà utilisé est accepté : la liste le retrouve pour avertir', async () => {
      await post({ nom: 'Autre Diallo', telephone: '622 00 00 00' }).expect(
        201,
      );

      const matches = (await list('?search=622000000')).data
        .map((s) => s.nom)
        .sort();

      expect(matches).toEqual(['Autre Diallo', 'Grossiste Diallo']);
    });

    it('refuse un nom absent ou trop court, un e-mail invalide, un champ inconnu : 400', async () => {
      await post({}).expect(400);
      await post({ nom: 'A' }).expect(400);
      await post({ nom: 'Valide', email: 'pas-un-email' }).expect(400);
      await post({ nom: 'Valide', dette: 5 }).expect(400);
    });
  });

  describe('PATCH /suppliers/:id', () => {
    it('modifie ce qui est envoyé, le reste ne bouge pas', async () => {
      const res = await patch(CAMARA, {
        quartier: 'Matam',
        contact: 'Ibrahima',
      }).expect(200);

      expect((res.body as Envelope<Supplier>).data).toMatchObject({
        nom: 'Camara et fils',
        quartier: 'Matam',
        contact: 'Ibrahima',
        telephone: '+224 628 11 22 33',
      });
    });

    it('vider un champ l’efface', async () => {
      const res = await patch(CAMARA, { contact: '' }).expect(200);

      expect((res.body as Envelope<Supplier>).data.contact).toBeNull();
    });

    it('désactive sans rien supprimer : la dette et les achats restent', async () => {
      const res = await patch(DIALLO, { actif: false }).expect(200);

      expect((res.body as Envelope<Supplier>).data).toMatchObject({
        actif: false,
        dette: 100_000,
        achats: 2,
      });
      expect(
        await prisma.purchase.count({ where: { supplierId: DIALLO } }),
      ).toBe(2);
      await patch(DIALLO, { actif: true }).expect(200);
    });

    it('une fiche d’une autre boutique ou inconnue : 404, rien n’est modifié', async () => {
      await patch(VOISIN, { nom: 'Piraté' }).expect(404);
      await patch('00000000-0000-4000-8000-0000000fffff', {
        nom: 'Fantôme',
      }).expect(404);

      const voisin = await prisma.supplier.findUniqueOrThrow({
        where: { id: VOISIN },
      });
      expect(voisin.nom).toBe('Fournisseur voisin');
      expect(voisin.boutiqueId).toBe(autreBoutiqueId);
    });

    it('refuse un nom trop court ou un champ inconnu : 400', async () => {
      await patch(CAMARA, { nom: 'A' }).expect(400);
      await patch(CAMARA, { dette: 0 }).expect(400);
    });
  });

  describe('lien avec les produits', () => {
    const unitId = '00000000-0000-4000-8000-0000000000a1';

    it('un produit se rattache à un fournisseur actif de la boutique, pas à un désactivé ni à un voisin', async () => {
      await prisma.unit.create({
        data: { id: unitId, boutiqueId, code: 'PIECE', nom: 'pièce' },
      });
      const create = (supplierId: string) =>
        request(server)
          .post('/api/v1/products')
          .set(auth(admin))
          .send({
            nom: `Produit ${supplierId.slice(-4)}`,
            unitId,
            prixVente: 1000,
            supplierId,
          });

      await create(CAMARA).expect(201);
      await create(BAH).expect(400);
      await create(VOISIN).expect(400);
    });
  });
});
