/**
 * Réglages de la boutique et de mon profil sur une vraie base PostgreSQL : droits, logo,
 * identifiant, audit, moyens de paiement à l'encaissement et à la synchronisation. Jamais sur Neon :
 * la base est vidée au démarrage.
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
import { StockLedger } from '../src/modules/stock/stock-ledger';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';
const ADMIN_ID = '622000901';
const VENDEUR_ID = '622000902';
const AUTRE_ID = '622000903';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code?: string; details?: Record<string, unknown> };
}
interface Shop {
  nom: string;
  slogan: string | null;
  email: string | null;
  rccm: string | null;
  numeroMarchand: string | null;
  logoUrl: string | null;
  recuLargeurMm: number;
  moyensPaiement: string[];
  messageRecu: string | null;
}

const image = (ko: number): string =>
  `data:image/png;base64,${'A'.repeat(Math.ceil((ko * 1024 * 4) / 3))}`;

describe('Réglages (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';
  const EAU = '00000000-0000-4000-8000-00000000d002';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const body = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const errorCode = (res: { body: unknown }) =>
    (res.body as Envelope<unknown>).error?.code;
  const patchShop = (data: object, token = admin) =>
    request(server).patch('/api/v1/boutique').set(auth(token)).send(data);
  const shop = async (token = admin) =>
    body<Shop>(
      await request(server)
        .get('/api/v1/boutique')
        .set(auth(token))
        .expect(200),
    );
  const sellOrange = (token = vendeur) =>
    request(server)
      .post('/api/v1/sales')
      .set(auth(token))
      .send({
        lignes: [{ productId: EAU, quantiteSaisie: 1 }],
        paiements: [{ moyen: 'ORANGE_MONEY', montant: 1_000 }],
      });

  async function login(identifiant: string): Promise<string> {
    const res = await request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return body<{ accessToken: string }>(res).accessToken;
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
    const ledger = app.get(StockLedger);
    server = app.getHttpServer() as App;
    await resetDatabase(prisma);
    const boutique = await prisma.boutique.create({
      data: {
        nom: 'Chez Mariam',
        email: 'mariam@example.com',
        rccm: 'RCCM-1',
        nif: 'NIF-1',
        numeroMarchand: '622111111',
      },
    });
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
          nom: 'Aminata',
          identifiant: VENDEUR_ID,
          passwordHash,
          role: 'VENDEUR',
        },
        {
          boutiqueId,
          nom: 'Autre',
          identifiant: AUTRE_ID,
          passwordHash,
          role: 'VENDEUR',
        },
      ],
    });
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { identifiant: ADMIN_ID },
    });
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    await prisma.product.create({
      data: {
        id: EAU,
        boutiqueId,
        unitId: UNITE,
        nom: 'Eau',
        prixVente: 1_000n,
        coutRevient: 400n,
      },
    });
    await prisma.$transaction((tx) =>
      ledger.record(tx, {
        boutiqueId,
        productId: EAU,
        type: 'RECEPTION',
        quantite: 50,
        userId: adminUser.id,
        occurredAt: new Date(),
      }),
    );
    admin = await login(ADMIN_ID);
    vendeur = await login(VENDEUR_ID);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('les droits', () => {
    it('le vendeur ne modifie pas la boutique ni son logo', async () => {
      await patchShop({ nom: 'Pirate' }, vendeur).expect(403);
      await request(server)
        .put('/api/v1/boutique/logo')
        .set(auth(vendeur))
        .send({ image: image(5) })
        .expect(403);
      await request(server)
        .delete('/api/v1/boutique/logo')
        .set(auth(vendeur))
        .expect(403);
    });

    it('le vendeur lit ce qui sert à vendre, pas l’e-mail ni RCCM/NIF', async () => {
      const seen = await shop(vendeur);
      expect(seen.nom).toBe('Chez Mariam');
      expect(seen.numeroMarchand).toBe('622111111');
      expect(seen.email).toBeNull();
      expect(seen.rccm).toBeNull();
      expect((await shop(admin)).email).toBe('mariam@example.com');
    });
  });

  describe('la boutique', () => {
    it('enregistre les champs et écrit l’audit « avant → après »', async () => {
      await patchShop({
        slogan: 'Tout pour la maison',
        messageRecu: 'Merci de votre visite',
        recuLargeurMm: 58,
      }).expect(200);
      const saved = await shop();
      expect(saved.slogan).toBe('Tout pour la maison');
      expect(saved.recuLargeurMm).toBe(58);
      const rows = await prisma.auditLog.findMany({
        where: { boutiqueId, action: 'boutique.update' },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.avant).toEqual({
        slogan: null,
        messageRecu: null,
        recuLargeurMm: 80,
      });
      expect(rows[0]?.apres).toEqual({
        slogan: 'Tout pour la maison',
        messageRecu: 'Merci de votre visite',
        recuLargeurMm: 58,
      });
      expect(rows[0]?.userId).not.toBeNull();
    });

    it('un enregistrement qui ne change rien n’écrit pas d’audit', async () => {
      await patchShop({ recuLargeurMm: 58 }).expect(200);
      expect(
        await prisma.auditLog.count({
          where: { boutiqueId, action: 'boutique.update' },
        }),
      ).toBe(1);
    });

    it('refuse un nom trop court, une largeur inconnue, aucun moyen de paiement, un e-mail faux', async () => {
      await patchShop({ nom: 'A' }).expect(400);
      await patchShop({ recuLargeurMm: 70 }).expect(400);
      await patchShop({ moyensPaiement: [] }).expect(400);
      await patchShop({ email: 'pas-un-email' }).expect(400);
      await patchShop({ email: '' }).expect(200);
      expect((await shop()).email).toBeNull();
    });
  });

  describe('le logo', () => {
    it('envoi, remplacement, retrait', async () => {
      const put = (data: string) =>
        request(server)
          .put('/api/v1/boutique/logo')
          .set(auth(admin))
          .send({ image: data });
      const first = image(10);
      expect(body<Shop>(await put(first).expect(200)).logoUrl).toBe(first);
      const second = image(12);
      expect((await shop(vendeur)).logoUrl).toBe(first);
      expect(body<Shop>(await put(second).expect(200)).logoUrl).toBe(second);
      expect(
        body<Shop>(
          await request(server)
            .delete('/api/v1/boutique/logo')
            .set(auth(admin))
            .expect(200),
        ).logoUrl,
      ).toBeNull();
    });

    it('refuse une image trop lourde ou d’un mauvais format', async () => {
      const put = (data: string) =>
        request(server)
          .put('/api/v1/boutique/logo')
          .set(auth(admin))
          .send({ image: data });
      const heavy = await put(image(60)).expect(413);
      expect(errorCode(heavy)).toBe('IMAGE_TOO_LARGE');
      expect(
        errorCode(
          await put('data:image/gif;base64,' + 'A'.repeat(100)).expect(422),
        ),
      ).toBe('IMAGE_INVALID');
    });

    it('le logo n’est jamais envoyé par /sync/pull', async () => {
      const marker = image(10);
      await request(server)
        .put('/api/v1/boutique/logo')
        .set(auth(admin))
        .send({ image: marker })
        .expect(200);
      const pull = await request(server)
        .get('/api/v1/sync/pull')
        .set(auth(vendeur));
      expect(JSON.stringify(pull.body)).not.toContain(marker.slice(0, 80));
      expect(JSON.stringify(pull.body)).not.toContain('logoUrl');
    });
  });

  describe('mon profil', () => {
    it('modifie mon nom, mon téléphone et ma photo', async () => {
      const res = await request(server)
        .patch('/api/v1/auth/me')
        .set(auth(vendeur))
        .send({ nom: 'Aminata Bah', telephone: '622999888', photo: image(8) })
        .expect(200);
      expect(
        body<{ nom: string; telephone: string; photoUrl: string }>(res),
      ).toMatchObject({
        nom: 'Aminata Bah',
        telephone: '622999888',
      });
      const back = await request(server)
        .patch('/api/v1/auth/me')
        .set(auth(vendeur))
        .send({ photo: null, telephone: '' })
        .expect(200);
      expect(body<{ photoUrl: string | null }>(back).photoUrl).toBeNull();
    });

    it('liste mes appareils connectés et marque le mien', async () => {
      const res = await request(server)
        .get('/api/v1/auth/me/appareils')
        .set(auth(vendeur))
        .expect(200);
      const list = body<{ courant: boolean }[]>(res);
      expect(list.filter((s) => s.courant)).toHaveLength(1);
    });

    it('l’identifiant : mot de passe exigé, unicité, puis connexion avec le nouveau', async () => {
      const change = (identifiant: string, motDePasse: string) =>
        request(server)
          .post('/api/v1/auth/me/identifiant')
          .set(auth(vendeur))
          .send({ identifiant, motDePasse });
      expect(
        errorCode(await change('nouveau.nom', 'mauvais-mdp').expect(403)),
      ).toBe('WRONG_PASSWORD');
      expect(errorCode(await change(AUTRE_ID, MOT_DE_PASSE).expect(409))).toBe(
        'IDENTIFIANT_ALREADY_USED',
      );
      await change('aminata.bah', MOT_DE_PASSE).expect(200);
      expect(
        await prisma.auditLog.count({
          where: { boutiqueId, action: 'user.identifiant' },
        }),
      ).toBe(1);
      await request(server)
        .post('/api/v1/auth/login')
        .send({ identifiant: 'aminata.bah', motDePasse: MOT_DE_PASSE })
        .expect(200);
    });
  });

  describe('les moyens de paiement', () => {
    beforeAll(async () => {
      await patchShop({ moyensPaiement: ['ESPECES', 'MTN_MOMO'] }).expect(200);
    });

    it('un moyen désactivé est refusé à l’encaissement', async () => {
      const res = await sellOrange().expect(422);
      expect(errorCode(res)).toBe('PAYMENT_METHOD_DISABLED');
      expect((res.body as Envelope<unknown>).error?.details).toEqual({
        moyen: 'ORANGE_MONEY',
      });
    });

    it('un moyen actif passe', async () => {
      await request(server)
        .post('/api/v1/sales')
        .set(auth(vendeur))
        .send({
          lignes: [{ productId: EAU, quantiteSaisie: 1 }],
          paiements: [{ moyen: 'MTN_MOMO', montant: 1_000 }],
        })
        .expect(201);
    });

    it('à la synchronisation, la vente est gardée et marquée « à vérifier »', async () => {
      const id = randomUUID();
      const res = await request(server)
        .post('/api/v1/sync/push')
        .set(auth(vendeur))
        .send({
          operations: [
            {
              opId: randomUUID(),
              type: 'sale.create',
              entityId: id,
              occurredAt: new Date().toISOString(),
              payload: {
                lignes: [{ productId: EAU, quantiteSaisie: 1 }],
                paiements: [{ moyen: 'ORANGE_MONEY', montant: 1_000 }],
              },
            },
          ],
        })
        .expect(200);
      const result = body<{ resultats: { statut: string }[] }>(res)
        .resultats[0];
      expect(result?.statut).toBe('A_VERIFIER');
      expect(await prisma.sale.count({ where: { id } })).toBe(1);
      expect(
        await prisma.anomaly.count({
          where: { boutiqueId, entityId: id, resolu: false },
        }),
      ).toBe(1);
    });

    it('le journal retient le changement des moyens de paiement', async () => {
      const rows = await prisma.auditLog.findMany({
        where: { boutiqueId, action: 'boutique.update' },
        orderBy: { createdAt: 'desc' },
        take: 1,
      });
      expect(rows[0]?.apres).toEqual({
        moyensPaiement: ['ESPECES', 'MTN_MOMO'],
      });
    });
  });
});
