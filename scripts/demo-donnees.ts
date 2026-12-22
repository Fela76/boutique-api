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
 * Relançable sans doublon : fournisseurs, clients et produits sont retrouvés par leur nom ; seuls les
 * produits créés au passage reçoivent un achat ; les ventes et les dépenses ne sont ajoutées que si la
 * boutique n'en a aucune.
 *
 * Sécurité : le script refuse toute adresse qui n'est pas locale (localhost), sauf `DEMO_AUTORISER_DISTANT=oui`.
 * Les images sont les dessins de `boutique-web/public/demo/produits/<slug>.svg`, stockés dans la base en « data: » comme les photos prises depuis le formulaire.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  asArray,
  asRecord,
  byName,
  call,
  daysAgo,
  fail,
  hasAny,
  listAll,
  requiredEnv,
  setToken,
  str,
  API,
} from './demo-api';
import { DEMO_PRODUCTS } from './demo-catalogue';
import {
  BASKETS,
  CUSTOMERS,
  EXPENSES,
  SUPPLIERS,
  type Basket,
} from './demo-donnees-jeu';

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
  setToken(str(result, 'accessToken'));
}

interface Context {
  units: Map<string, string>;
  categories: Map<string, string>;
  expenseCategories: Map<string, string>;
  supplierIds: string[];
  customerIds: string[];
  productIds: Map<string, string>;
  /** Les produits créés par CE passage : seuls eux reçoivent un achat (sinon le stock serait doublé). */
  newSlugs: Set<string>;
}

async function createPeople(ctx: Context): Promise<void> {
  console.warn('Fournisseurs et clients (ceux qui existent déjà sont gardés)…');
  const suppliers = byName(await listAll('/suppliers', 'fournisseurs'));
  for (const supplier of SUPPLIERS) {
    const known = suppliers.get(supplier.nom);
    if (known !== undefined) {
      ctx.supplierIds.push(known);
      continue;
    }
    const created = asRecord(
      await call('POST', '/suppliers', supplier),
      'fournisseur',
    );
    ctx.supplierIds.push(str(created, 'id'));
  }
  const customers = byName(await listAll('/customers', 'clients'));
  for (const customer of CUSTOMERS) {
    const known = customers.get(customer.nom);
    if (known !== undefined) {
      ctx.customerIds.push(known);
      continue;
    }
    const created = asRecord(
      await call('POST', '/customers', customer),
      'client',
    );
    ctx.customerIds.push(str(created, 'id'));
  }
}

async function createProducts(ctx: Context): Promise<void> {
  console.warn('Produits et images (trouvés par leur nom, jamais en double)…');
  const known = byName(await listAll('/products', 'produits'));
  for (const [index, product] of DEMO_PRODUCTS.entries()) {
    const existing = known.get(product.nom);
    if (existing !== undefined) {
      ctx.productIds.set(product.slug, existing);
      continue;
    }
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
    ctx.newSlugs.add(product.slug);
  }
}

async function receiveStock(ctx: Context): Promise<void> {
  console.warn('Achats et réceptions (le stock vient d’ici)…');
  for (const [s, supplierId] of ctx.supplierIds.entries()) {
    const mine = DEMO_PRODUCTS.filter(
      (p, i) => i % ctx.supplierIds.length === s && ctx.newSlugs.has(p.slug),
    );
    if (mine.length === 0) continue;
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
  if (await hasAny('/sales')) {
    console.warn('Ventes : la boutique en a déjà, rien n’est ajouté.');
    return;
  }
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
  if (await hasAny('/expenses')) {
    console.warn('Dépenses : la boutique en a déjà, rien n’est ajouté.');
    return;
  }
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
    newSlugs: new Set(),
  };
  await createPeople(ctx);
  await createProducts(ctx);
  await receiveStock(ctx);
  await makeSales(ctx);
  await makeExpenses(ctx);
  console.warn(
    `Boutique de démonstration prête : ${SUPPLIERS.length} fournisseurs, ${CUSTOMERS.length} clients, ${DEMO_PRODUCTS.length} produits, ${BASKETS.length + 5} ventes, ${EXPENSES.length} dépenses.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
