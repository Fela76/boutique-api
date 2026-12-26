/**
 * Contrôle des saisies de bout en bout : ce qui est refusé, avec quel code, et ce qui doit continuer
 * à marcher (ancien mot de passe, ancien compte, anciennes données, fiches modifiées champ par champ).
 * Il passe par le même contrôle que la production (`createValidationPipe`). Jamais sur Neon : la
 * base est vidée au démarrage.
 */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/validation/validation-error';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

const MOT_DE_PASSE = 'definitif-2';

interface Envelope<T> {
  success: boolean;
  data: T;
}
interface ErrorBody {
  error: {
    statusCode: number;
    code?: string;
    message: string | string[];
    details?: { fields?: { field: string; code: string }[] };
  };
}
interface Result {
  statut: string;
  erreur: string | null;
  code: string | null;
}

/** Le texte de toutes les entrées d'un fichier .xlsx (un zip) : de quoi relire ses cellules. */
function unzipText(buffer: Buffer): string {
  const parts: string[] = [];
  let offset = 0;
  while (
    offset + 30 <= buffer.length &&
    buffer.readUInt32LE(offset) === 0x04034b50
  ) {
    const flags = buffer.readUInt16LE(offset + 6);
    const method = buffer.readUInt16LE(offset + 8);
    let compressed = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const start = offset + 30 + nameLength + extraLength;
    if ((flags & 0x08) !== 0 && compressed === 0) {
      // Taille donnée après les octets : on cherche la fin de l'entrée suivante.
      const next = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), start);
      const end = next === -1 ? buffer.length : next;
      const raw = buffer.subarray(start, end);
      parts.push(method === 8 ? tryInflate(raw) : raw.toString('utf8'));
      offset = end;
      continue;
    }
    const raw = buffer.subarray(start, start + compressed);
    parts.push(method === 8 ? tryInflate(raw) : raw.toString('utf8'));
    compressed = Math.max(compressed, 1);
    offset = start + compressed;
  }
  return parts.join('\n');
}
function tryInflate(raw: Buffer): string {
  for (let trim = 0; trim <= 24; trim += 1) {
    try {
      return inflateRawSync(raw.subarray(0, raw.length - trim)).toString(
        'utf8',
      );
    } catch {
      // On retire quelques octets de fin (descripteur de données) et on réessaie.
    }
  }
  return '';
}

describe('Contrôle des saisies (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let admin = '';
  let vendeur = '';
  let boutiqueId = '';
  const UNITE = '00000000-0000-4000-8000-0000000000a1';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const data = <T>(res: { body: unknown }): T => (res.body as Envelope<T>).data;
  const errorOf = (res: { body: unknown }) => (res.body as ErrorBody).error;
  const post = (path: string, body: object, token = admin) =>
    request(server).post(`/api/v1${path}`).set(auth(token)).send(body);
  const patch = (path: string, body: object, token = admin) =>
    request(server).patch(`/api/v1${path}`).set(auth(token)).send(body);

  /** Refus attendu : 400, `VALIDATION_ERROR`, et ce champ avec ce code. */
  async function expectRefused(
    path: string,
    body: object,
    field: string,
    code: string,
  ): Promise<void> {
    const res = await post(path, body).expect(400);
    const error = errorOf(res);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details?.fields).toEqual(
      expect.arrayContaining([{ field, code }]),
    );
  }

  function login(identifiant: string, motDePasse = MOT_DE_PASSE) {
    return request(server)
      .post('/api/v1/auth/login')
      .send({ identifiant, motDePasse });
  }
  const token = async (identifiant: string): Promise<string> =>
    data<{ accessToken: string }>(await login(identifiant).expect(200))
      .accessToken;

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
    const boutique = await prisma.boutique.create({ data: { nom: 'Test' } });
    boutiqueId = boutique.id;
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
        {
          // Un compte d'avant les nouvelles règles : majuscules dans l'identifiant, mot de passe de 6 caractères.
          boutiqueId,
          nom: 'Ancien',
          identifiant: 'Ancien.Compte',
          passwordHash: await bcrypt.hash('abc123', 4),
          role: 'VENDEUR',
        },
      ],
    });
    await prisma.unit.create({
      data: { id: UNITE, boutiqueId, code: 'PIECE', nom: 'pièce' },
    });
    admin = await token('622000111');
    vendeur = await token('622000222');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  describe('les saisies piégées sont refusées, avec le champ et un code stable', () => {
    it.each([
      ['nom vide « espaces »', { nom: '   ' }, 'nom', 'text.required'],
      [
        'nom avec balise',
        { nom: '<img src=x onerror=alert(1)>' },
        'nom',
        'name.invalid-char',
      ],
      [
        'nom en formule',
        { nom: '=HYPERLINK("http://x","y")' },
        'nom',
        'name.formula',
      ],
      ['nom invisible seul', { nom: '\u200B\u200B' }, 'nom', 'text.required'],
      [
        'téléphone « abcdef »',
        { nom: 'Mariam Camara', telephone: 'abcdef' },
        'telephone',
        'phone.invalid',
      ],
      [
        'téléphone « 6 »',
        { nom: 'Mariam Camara', telephone: '6' },
        'telephone',
        'phone.invalid',
      ],
      [
        'observations avec balise',
        { nom: 'Mariam Camara', observations: '<script>x</script>' },
        'observations',
        'text.tags',
      ],
    ])('client : %s', async (_label, body, field, code) => {
      await expectRefused('/customers', body, field, code);
    });

    it.each([
      ['nom vide', { nom: '  ', unitId: UNITE }, 'nom', 'text.required'],
      ['nom en formule', { nom: '=1+1', unitId: UNITE }, 'nom', 'name.formula'],
      [
        'clé EAN fausse',
        { nom: 'Savon', unitId: UNITE, codeBarres: '3017620422004' },
        'codeBarres',
        'barcode.checksum',
      ],
      [
        'code trop court',
        { nom: 'Savon', unitId: UNITE, codeBarres: 'ab' },
        'codeBarres',
        'barcode.invalid',
      ],
      [
        'prix décimal',
        { nom: 'Savon', unitId: UNITE, prixVente: 12.5 },
        'prixVente',
        'amount.invalid',
      ],
      [
        'prix trop grand',
        { nom: 'Savon', unitId: UNITE, prixVente: 2e12 },
        'prixVente',
        'amount.max',
      ],
      [
        'prix en texte',
        { nom: 'Savon', unitId: UNITE, prixVente: '5000' },
        'prixVente',
        'amount.invalid',
      ],
      [
        'seuil énorme',
        { nom: 'Savon', unitId: UNITE, seuilAlerte: 5_000_000 },
        'seuilAlerte',
        'quantity.max',
      ],
      [
        'péremption à 50 ans',
        { nom: 'Savon', unitId: UNITE, datePeremption: '2077-01-01' },
        'datePeremption',
        'date.range',
      ],
      [
        'image qui n’en est pas une',
        {
          nom: 'Savon',
          unitId: UNITE,
          imageUrl: 'data:image/png;base64,PHN2Zz48L3N2Zz4=',
        },
        'imageUrl',
        'image.invalid',
      ],
      [
        'image SVG',
        {
          nom: 'Savon',
          unitId: UNITE,
          imageUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        },
        'imageUrl',
        'image.invalid',
      ],
    ])('produit : %s', async (_label, body, field, code) => {
      await expectRefused('/products', body, field, code);
    });

    it.each([
      [
        'mot de passe de 6 caractères',
        {
          nom: 'Fanta Bah',
          identifiant: 'fanta.bah',
          motDePasseProvisoire: 'abc123',
          role: 'VENDEUR',
        },
        'motDePasseProvisoire',
        'password.too-short',
      ],
      [
        'mot de passe d’espaces',
        {
          nom: 'Fanta Bah',
          identifiant: 'fanta.bah',
          motDePasseProvisoire: '          ',
          role: 'VENDEUR',
        },
        'motDePasseProvisoire',
        'password.only-spaces',
      ],
      [
        'mot de passe sans chiffre',
        {
          nom: 'Fanta Bah',
          identifiant: 'fanta.bah',
          motDePasseProvisoire: 'abcdefghij',
          role: 'VENDEUR',
        },
        'motDePasseProvisoire',
        'password.weak',
      ],
      [
        'mot de passe = identifiant',
        {
          nom: 'Fanta Bah',
          identifiant: 'fanta.bah1',
          motDePasseProvisoire: 'Fanta.Bah1',
          role: 'VENDEUR',
        },
        'motDePasseProvisoire',
        'password.same-as-login',
      ],
      [
        'identifiant « a b c »',
        {
          nom: 'Fanta Bah',
          identifiant: 'a b c',
          motDePasseProvisoire: 'Boutik2026',
          role: 'VENDEUR',
        },
        'identifiant',
        'identifiant.invalid',
      ],
      [
        'nom avec chiffres',
        {
          nom: 'Fanta 2',
          identifiant: 'fanta.bah',
          motDePasseProvisoire: 'Boutik2026',
          role: 'VENDEUR',
        },
        'nom',
        'name.invalid-char',
      ],
    ])('utilisateur : %s', async (_label, body, field, code) => {
      await expectRefused('/users', body, field, code);
    });

    it('le refus ne renvoie jamais la valeur saisie', async () => {
      const secret = 'SECRET-<b>-Zorglub';
      const res = await post('/customers', { nom: secret }).expect(400);
      expect(JSON.stringify(res.body)).not.toContain('Zorglub');
    });

    it('un champ inconnu est refusé (liste blanche)', async () => {
      const res = await post('/customers', {
        nom: 'Mariam Camara',
        role: 'ADMIN',
      }).expect(400);
      expect(errorOf(res).details?.fields).toEqual(
        expect.arrayContaining([{ field: 'role', code: 'field.unknown' }]),
      );
    });
  });

  describe('ce qui est valide est enregistré nettoyé', () => {
    it('client : espaces réduits, téléphone normalisé', async () => {
      const res = await post('/customers', {
        nom: '  Mariam   Camara ',
        telephone: '622 11 22 33',
        quartier: '  Ratoma ',
      }).expect(201);
      const customer = data<{
        nom: string;
        telephone: string;
        quartier: string;
      }>(res);
      expect(customer.nom).toBe('Mariam Camara');
      expect(customer.telephone).toBe('+224622112233');
      expect(customer.quartier).toBe('Ratoma');
    });

    it('utilisateur : identifiant en minuscules ; un téléphone devient ses 9 chiffres', async () => {
      const a = await post('/users', {
        nom: 'Fanta Bah',
        identifiant: 'Fanta.BAH',
        motDePasseProvisoire: 'Boutik2026',
        role: 'VENDEUR',
      }).expect(201);
      expect(data<{ identifiant: string }>(a).identifiant).toBe('fanta.bah');
      const b = await post('/users', {
        nom: 'Moussa Sylla',
        identifiant: '+224 622 00 00 05',
        motDePasseProvisoire: 'Boutik2026',
        role: 'VENDEUR',
      }).expect(201);
      expect(data<{ identifiant: string }>(b).identifiant).toBe('622000005');
      // Il se connecte aussi bien avec ses 9 chiffres qu'avec le « +224 » et des espaces.
      await login('622000005', 'Boutik2026').expect(200);
      await login('+224 622 00 00 05', 'Boutik2026').expect(200);
    });

    it('produit : nom nettoyé, code-barres EAN valide accepté', async () => {
      const res = await post('/products', {
        nom: '  Savon   Lux 125 g ',
        unitId: UNITE,
        prixVente: 2500,
        codeBarres: '3017620422003',
      }).expect(201);
      const product = data<{ nom: string; codeBarres: string }>(res);
      expect(product.nom).toBe('Savon Lux 125 g');
      expect(product.codeBarres).toBe('3017620422003');
    });
  });

  describe('mots de passe : la connexion ne change pas, la création et le changement oui', () => {
    it('un compte avec un mot de passe de 6 caractères et un identifiant à majuscules se connecte toujours', async () => {
      await login('Ancien.Compte', 'abc123').expect(200);
      await login('ancien.compte', 'abc123').expect(200);
    });

    it('un mauvais mot de passe reste un simple refus 401', async () => {
      await login('622000222', 'x').expect(401);
    });

    it('le changement de mot de passe applique la règle', async () => {
      const res = await post('/auth/change-password', {
        motDePasseActuel: MOT_DE_PASSE,
        nouveauMotDePasse: 'abcdefgh',
      }).expect(400);
      expect(errorOf(res).details?.fields).toEqual(
        expect.arrayContaining([
          { field: 'nouveauMotDePasse', code: 'password.weak' },
        ]),
      );
    });

    it('la réinitialisation applique la règle', async () => {
      const target = await prisma.user.findFirstOrThrow({
        where: { boutiqueId, identifiant: 'Ancien.Compte' },
      });
      const weak = await post(`/users/${target.id}/reset-password`, {
        motDePasseProvisoire: 'abc123',
      }).expect(400);
      expect(errorOf(weak).details?.fields).toEqual(
        expect.arrayContaining([
          { field: 'motDePasseProvisoire', code: 'password.too-short' },
        ]),
      );
      await post(`/users/${target.id}/reset-password`, {
        motDePasseProvisoire: 'Nouveau2026',
      }).expect(204);
    });
  });

  describe('les anciennes données ne sont pas touchées', () => {
    it('une fiche ancienne se modifie champ par champ : seul ce qui est envoyé est contrôlé', async () => {
      const old = await prisma.customer.create({
        data: { id: randomUUID(), boutiqueId, nom: 'A', telephone: '6' },
      });
      await patch(`/customers/${old.id}`, {
        observations: 'bon client',
      }).expect(200);
      const bad = await patch(`/customers/${old.id}`, {
        telephone: '6',
      }).expect(400);
      expect(errorOf(bad).details?.fields).toEqual(
        expect.arrayContaining([{ field: 'telephone', code: 'phone.invalid' }]),
      );
      const kept = await prisma.customer.findUniqueOrThrow({
        where: { id: old.id },
      });
      expect(kept.telephone).toBe('6');
      expect(kept.nom).toBe('A');
    });
  });

  describe('la synchronisation applique les mêmes règles', () => {
    const op = (type: string, payload: object, entityId = randomUUID()) => ({
      opId: randomUUID(),
      type,
      entityId,
      occurredAt: new Date().toISOString(),
      payload,
    });
    const push = async (operations: object[]): Promise<Result[]> => {
      const res = await request(server)
        .post('/api/v1/sync/push')
        .set(auth(admin))
        .send({ operations })
        .expect(200);
      return data<{ resultats: Result[] }>(res).resultats;
    };

    it.each([
      [
        'customer.create',
        { nom: 'Mariam Camara', telephone: 'abcdef' },
        'telephone',
      ],
      ['customer.create', { nom: '   ' }, 'nom'],
      ['customer.create', { nom: '=1+1' }, 'nom'],
      ['product.create', { nom: '<b>x</b>', unitId: UNITE }, 'nom'],
      [
        'product.create',
        { nom: 'Savon', unitId: UNITE, codeBarres: '3017620422004' },
        'codeBarres',
      ],
      ['supplier.create', { nom: 'Grossiste', email: 'pas-un-mail' }, 'email'],
      ['category.create', { nom: '' }, 'nom'],
      ['unit.create', { nom: '<i>' }, 'nom'],
      [
        'expense.create',
        {
          categoryId: randomUUID(),
          montant: 5000,
          moyen: 'ESPECES',
          date: '2999-01-01',
        },
        'date',
      ],
      [
        'expense.create',
        {
          categoryId: randomUUID(),
          montant: 12.5,
          moyen: 'ESPECES',
          date: '2026-01-01',
        },
        'montant',
      ],
      [
        'stock.exit',
        { productId: randomUUID(), quantite: 0.0001, motif: 'CASSE' },
        'quantite',
      ],
      [
        'sale.create',
        { lignes: [{ productId: randomUUID(), quantiteSaisie: -1 }] },
        'lignes.0.quantiteSaisie',
      ],
    ])('%s refusée : %j', async (type, payload, field) => {
      const [result] = await push([op(type, payload)]);
      expect(result?.statut).toBe('REJETEE');
      expect(result?.code).toBe('VALIDATION_ERROR');
      expect(result?.erreur).toContain(field);
    });

    it('une opération valide de la même file passe, la mauvaise est refusée seule', async () => {
      const goodId = randomUUID();
      const [bad, good] = await push([
        op('customer.create', { nom: 'Mariam Camara', telephone: 'abc' }),
        op(
          'customer.create',
          { nom: 'Fatoumata Bah', telephone: '622 33 44 55' },
          goodId,
        ),
      ]);
      expect(bad?.statut).toBe('REJETEE');
      expect(good?.statut).toBe('APPLIQUEE');
      const saved = await prisma.customer.findUniqueOrThrow({
        where: { id: goodId },
      });
      expect(saved.telephone).toBe('+224622334455');
    });
  });

  describe('les exports Excel neutralisent les formules', () => {
    it('un nom qui commence par « = » sort avec une apostrophe', async () => {
      const product = await prisma.product.create({
        data: {
          id: randomUUID(),
          boutiqueId,
          unitId: UNITE,
          nom: 'Eau',
          prixVente: 1000n,
          coutRevient: 400n,
        },
      });
      await prisma.productStock.upsert({
        where: { productId: product.id },
        create: { productId: product.id, boutiqueId, quantite: 50 },
        update: { quantite: 50 },
      });
      await post(
        '/sales',
        {
          lignes: [{ productId: product.id, quantiteSaisie: 1 }],
          paiements: [{ moyen: 'ESPECES', montant: 1000 }],
        },
        vendeur,
      ).expect(201);
      // Une donnée ancienne (écrite avant les règles) : le nom du vendeur commence par « = ».
      await prisma.user.updateMany({
        where: { boutiqueId, identifiant: '622000222' },
        data: { nom: '=HYPERLINK("http://x","y")' },
      });
      const res = await request(server)
        .get('/api/v1/sales/export?format=xlsx')
        .set(auth(admin))
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const text = unzipText(res.body as Buffer);
      expect(text).toContain("'=HYPERLINK");
      expect(text).not.toMatch(/>=HYPERLINK/);
    });
  });
});
