/**
 * Remplit une boutique de TEST avec des données de démonstration : fournisseurs,
 * clients, 28 produits avec leur image, achats reçus (donc du stock), ventes
 * (espèces, mobile money, à crédit) et dépenses.
 *
 * Tout passe par l'API (les mêmes routes que l'application) : le stock vient donc
 * des réceptions, les ventes sont numérotées par le serveur, les règles métier
 * s'appliquent. Rien n'écrit directement dans la base.
 *
 *   DEMO_IDENTIFIANT="..." DEMO_MOT_DE_PASSE="..." npm run demo:donnees
 *
 * Variables :
 *   DEMO_API_URL          défaut http://localhost:3010/api/v1
 *   DEMO_IDENTIFIANT      compte administrateur (le mot de passe provisoire doit déjà être changé)
 *   DEMO_MOT_DE_PASSE     son mot de passe actuel
 *
 * Sécurité : le script refuse de tourner si la boutique contient déjà des produits,
 * et refuse toute adresse qui n'est pas locale (localhost), sauf `DEMO_AUTORISER_DISTANT=oui`.
 * Les images sont les dessins de `boutique-web/public/demo/produits/<slug>.svg`, stockés dans la base en « data: » comme les photos prises depuis le formulaire.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_PRODUCTS } from './demo-catalogue';

const IMAGES_DIR = join(
  __dirname,
  '..',
  '..',
  'boutique-web',
  'public',
  'demo',
  'produits',
);

/** L'image part dans la base comme une vraie photo : « data:… » en base64, sans dépendre d'un fichier du web. */
function imageDataUrl(slug: string): string {
  const svg = readFileSync(join(IMAGES_DIR, `${slug}.svg`));
  return `data:image/svg+xml;base64,${svg.toString('base64')}`;
}

const API = (
  process.env.DEMO_API_URL ?? 'http://localhost:3010/api/v1'
).replace(/\/$/, '');

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(message);
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (value === undefined || value === '') fail(`${name} est obligatoire.`);
  return value;
}

let token = '';

/** Appel d'API : renvoie le contenu `data` de l'enveloppe, ou arrête avec le message du serveur. */
async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token === '' ? {} : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const parsed: unknown = text === '' ? null : JSON.parse(text);
  if (!response.ok) {
    const detail =
      isRecord(parsed) && isRecord(parsed.error)
        ? JSON.stringify(parsed.error.message)
        : text;
    fail(`${method} ${path} a échoué (${response.status}) : ${detail}`);
  }
  return isRecord(parsed) && 'data' in parsed ? parsed.data : parsed;
}

function asArray(value: unknown, what: string): Json[] {
  if (!Array.isArray(value)) fail(`Réponse inattendue : ${what}.`);
  return value.filter(isRecord);
}

function asRecord(value: unknown, what: string): Json {
  if (!isRecord(value)) fail(`Réponse inattendue : ${what}.`);
  return value;
}

function str(record: Json, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') fail(`Champ « ${key} » absent de la réponse.`);
  return value;
}

/** Une date `JJ` jours avant aujourd'hui, au format `AAAA-MM-JJ`. */
function daysAgo(days: number): string {
  const date = new Date(Date.now() - days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

async function login(): Promise<void> {
  const result = asRecord(
    await call('POST', '/auth/login', {
      identifiant: requiredEnv('DEMO_IDENTIFIANT'),
      motDePasse: requiredEnv('DEMO_MOT_DE_PASSE'),
    }),
    'connexion',
  );
  const user = asRecord(result.user ?? result.utilisateur, 'utilisateur');
  if (user.mustChangePassword === true) {
    fail(
      'Le mot de passe provisoire doit d’abord être changé (connectez-vous une fois dans l’application).',
    );
  }
  token = str(result, 'accessToken');
}

async function assertEmptyShop(): Promise<void> {
  const page = asArray(await call('GET', '/products?limit=1'), 'produits');
  if (page.length > 0) {
    fail('La boutique contient déjà des produits : rien n’a été ajouté.');
  }
}

function byName(rows: Json[]): Map<string, string> {
  return new Map(rows.map((row) => [str(row, 'nom'), str(row, 'id')]));
}

const SUPPLIERS = [
  {
    nom: 'Grossiste Diallo & Fils',
    telephone: '622 11 22 33',
    quartier: 'Madina',
  },
  {
    nom: 'SOBRAGUI Distribution',
    telephone: '628 40 50 60',
    quartier: 'Kaloum',
  },
  { nom: 'Importations Bah', telephone: '655 70 80 90', quartier: 'Matoto' },
];

const CUSTOMERS = [
  { nom: 'Mamadou Diallo', telephone: '622 11 22 33', quartier: 'Ratoma' },
  { nom: 'Fatoumata Camara', telephone: '664 22 33 44', quartier: 'Madina' },
  { nom: 'Ibrahima Sow', telephone: '621 55 66 77', quartier: 'Kaloum' },
  { nom: 'Aïssatou Barry', telephone: '666 12 34 56', quartier: 'Matoto' },
  { nom: 'Mariam Bangoura', telephone: '620 98 76 54', quartier: 'Dixinn' },
  { nom: 'Ousmane Condé', telephone: '657 43 21 09', quartier: 'Ratoma' },
];

const EXPENSES = [
  {
    categorie: 'Loyer',
    montant: 1_500_000,
    moyen: 'ESPECES',
    description: 'Loyer du mois',
    jours: 20,
  },
  {
    categorie: 'Électricité',
    montant: 280_000,
    moyen: 'ORANGE_MONEY',
    description: 'Facture EDG',
    jours: 12,
  },
  {
    categorie: 'Transport',
    montant: 75_000,
    moyen: 'ESPECES',
    description: 'Livraison de marchandises',
    jours: 6,
  },
  {
    categorie: 'Communication',
    montant: 50_000,
    moyen: 'ORANGE_MONEY',
    description: 'Crédit téléphone',
    jours: 4,
  },
  {
    categorie: 'Salaires',
    montant: 900_000,
    moyen: 'ESPECES',
    description: 'Aide-vendeur',
    jours: 3,
  },
  {
    categorie: 'Autres dépenses',
    montant: 35_000,
    moyen: 'ESPECES',
    description: 'Sacs et emballages',
    jours: 1,
  },
];

interface Context {
  units: Map<string, string>;
  categories: Map<string, string>;
  expenseCategories: Map<string, string>;
  supplierIds: string[];
  customerIds: string[];
  productIds: Map<string, string>;
}

type Basket = { slug: string; qty: number }[];

async function createPeople(ctx: Context): Promise<void> {
  console.warn('Fournisseurs et clients…');
  for (const supplier of SUPPLIERS) {
    const created = asRecord(
      await call('POST', '/suppliers', supplier),
      'fournisseur',
    );
    ctx.supplierIds.push(str(created, 'id'));
  }
  for (const customer of CUSTOMERS) {
    const created = asRecord(
      await call('POST', '/customers', customer),
      'client',
    );
    ctx.customerIds.push(str(created, 'id'));
  }
}

async function createProducts(ctx: Context): Promise<void> {
  console.warn('Produits et images…');
  for (const [index, product] of DEMO_PRODUCTS.entries()) {
    const created = asRecord(
      await call('POST', '/products', {
        nom: product.nom,
        unitId:
          ctx.units.get(product.unite) ??
          fail(`Unité « ${product.unite} » absente.`),
        categoryId:
          ctx.categories.get(product.categorie) ??
          fail(`Catégorie « ${product.categorie} » absente.`),
        supplierId: ctx.supplierIds[index % ctx.supplierIds.length],
        prixVente: product.prixVente,
        prixAchat: product.prixAchat,
        seuilAlerte: product.seuilAlerte,
        codeBarres: product.codeBarres,
        imageUrl: imageDataUrl(product.slug),
      }),
      'produit',
    );
    ctx.productIds.set(product.slug, str(created, 'id'));
  }
}

async function receiveStock(ctx: Context): Promise<void> {
  console.warn('Achats et réceptions (le stock vient d’ici)…');
  for (const [s, supplierId] of ctx.supplierIds.entries()) {
    const mine = DEMO_PRODUCTS.filter(
      (_, i) => i % ctx.supplierIds.length === s,
    );
    const purchase = asRecord(
      await call('POST', '/purchases', {
        date: daysAgo(14 - s * 3),
        supplierId,
        lignes: mine.map((p) => ({
          productId: ctx.productIds.get(p.slug),
          nbConditionnements: p.stock,
          coutConditionnement: p.prixAchat,
        })),
        paiement: { montant: 1_000_000, moyen: 'ESPECES' },
      }),
      'achat',
    );
    const id = str(purchase, 'id');
    const detail = asRecord(await call('GET', `/purchases/${id}`), 'achat');
    await call('POST', `/purchases/${id}/receptions`, {
      date: daysAgo(13 - s * 3),
      lignes: asArray(detail.lignes, 'lignes d’achat').map((ligne) => ({
        purchaseItemId: str(ligne, 'id'),
        quantite: Number(ligne.quantite),
      })),
    });
  }
}

const BASKETS: Basket[] = [
  [
    { slug: 'coca', qty: 3 },
    { slug: 'savon', qty: 2 },
  ],
  [
    { slug: 'riz-parfume', qty: 1 },
    { slug: 'huile', qty: 2 },
  ],
  [{ slug: 'eau', qty: 6 }],
  [
    { slug: 'sucre', qty: 2 },
    { slug: 'farine', qty: 1 },
    { slug: 'tomate', qty: 4 },
  ],
  [
    { slug: 'lessive', qty: 1 },
    { slug: 'javel', qty: 1 },
  ],
  [
    { slug: 'lait', qty: 2 },
    { slug: 'the', qty: 1 },
  ],
  [
    { slug: 'piles', qty: 2 },
    { slug: 'ampoule', qty: 1 },
  ],
  [
    { slug: 'spaghetti', qty: 3 },
    { slug: 'sardines', qty: 3 },
    { slug: 'cubes', qty: 1 },
  ],
  [
    { slug: 'nivea', qty: 1 },
    { slug: 'shampoing', qty: 1 },
  ],
  [{ slug: 'riz-local', qty: 1 }],
];

function basketTotal(basket: Basket): number {
  return basket.reduce((sum, item) => {
    const product = DEMO_PRODUCTS.find((p) => p.slug === item.slug);
    return sum + (product?.prixVente ?? 0) * item.qty;
  }, 0);
}

async function sell(
  ctx: Context,
  basket: Basket,
  paiements: { moyen: string; montant: number }[],
  customer?: number,
  remise?: number,
): Promise<void> {
  await call('POST', '/sales', {
    lignes: basket.map((item) => ({
      productId: ctx.productIds.get(item.slug),
      quantiteSaisie: item.qty,
    })),
    paiements,
    ...(customer === undefined
      ? {}
      : { customerId: ctx.customerIds[customer] }),
    ...(remise === undefined ? {} : { remise }),
  });
}

async function makeSales(ctx: Context): Promise<void> {
  console.warn('Ventes…');
  for (const [i, basket] of BASKETS.entries()) {
    const moyen = i % 3 === 0 ? 'ORANGE_MONEY' : 'ESPECES';
    await sell(ctx, basket, [{ moyen, montant: basketTotal(basket) }]);
  }
  const [
    first = [],
    ,
    ,
    third = [],
    fourth = [],
    ,
    ,
    seventh = [],
    ,
    last = [],
  ] = BASKETS;
  // À crédit : le client doit tout ou une partie.
  await sell(
    ctx,
    first,
    [{ moyen: 'ESPECES', montant: Math.floor(basketTotal(first) / 2) }],
    0,
  );
  await sell(ctx, last, [{ moyen: 'ESPECES', montant: 100_000 }], 1);
  await sell(ctx, third, [], 2);
  // Paiement partagé, puis remise.
  const half = Math.floor(basketTotal(seventh) / 2);
  await sell(
    ctx,
    seventh,
    [
      { moyen: 'ESPECES', montant: half },
      { moyen: 'ORANGE_MONEY', montant: basketTotal(seventh) - half },
    ],
    3,
  );
  await sell(
    ctx,
    fourth,
    [{ moyen: 'ESPECES', montant: basketTotal(fourth) - 2_000 }],
    4,
    2_000,
  );
}

async function makeExpenses(ctx: Context): Promise<void> {
  console.warn('Dépenses…');
  for (const expense of EXPENSES) {
    await call('POST', '/expenses', {
      categoryId:
        ctx.expenseCategories.get(expense.categorie) ??
        fail(`Catégorie « ${expense.categorie} » absente.`),
      montant: expense.montant,
      moyen: expense.moyen,
      date: daysAgo(expense.jours),
      description: expense.description,
    });
  }
}

async function main(): Promise<void> {
  if (
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(`${API}/`) &&
    process.env.DEMO_AUTORISER_DISTANT !== 'oui'
  ) {
    fail(
      'Adresse non locale : ce script ne remplit que des boutiques de test.',
    );
  }
  await login();
  await assertEmptyShop();
  const ctx: Context = {
    units: byName(asArray(await call('GET', '/units'), 'unités')),
    categories: byName(asArray(await call('GET', '/categories'), 'catégories')),
    expenseCategories: byName(
      asArray(
        await call('GET', '/expense-categories'),
        'catégories de dépenses',
      ),
    ),
    supplierIds: [],
    customerIds: [],
    productIds: new Map(),
  };
  await createPeople(ctx);
  await createProducts(ctx);
  await receiveStock(ctx);
  await makeSales(ctx);
  await makeExpenses(ctx);
  console.warn(
    `Terminé : ${SUPPLIERS.length} fournisseurs, ${CUSTOMERS.length} clients, ${DEMO_PRODUCTS.length} produits, ${BASKETS.length + 5} ventes, ${EXPENSES.length} dépenses.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
