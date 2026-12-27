/**
 * Supprime UNE boutique de la base, mais seulement si elle est vide : aucun produit, aucune vente,
 * aucun client, fournisseur, achat, dépense, inventaire ni mouvement de stock. Elle ne contient alors
 * que ce que le seed y a mis (unités, catégories, comptes). Sert à nettoyer une boutique d'essai
 * créée par erreur ; jamais à effacer une vraie boutique : une boutique qui a servi est refusée.
 *
 *   npm run boutique:vides                                  # liste les boutiques et dit lesquelles sont vides
 *   npm run boutique:supprimer-vide -- --boutique <id>      # APERÇU : ne supprime rien
 *   npm run boutique:supprimer-vide -- --boutique <id> --confirmer
 *
 * La base visée est celle de DATABASE_URL (le fichier .env) : le script affiche son adresse
 * (sans mot de passe) avant d'agir. Tout se passe dans une seule transaction : en cas d'erreur,
 * rien n'est supprimé. Refus aussi si c'est la seule boutique de la base.
 */
import { PrismaClient } from '@prisma/client';

/** Ce qui prouve qu'une boutique a servi : une seule ligne dans l'une de ces tables la protège. */
const BUSINESS_TABLES = [
  'products',
  'product_packagings',
  'product_stock',
  'sales',
  'customers',
  'customer_payments',
  'suppliers',
  'supplier_payments',
  'purchases',
  'purchase_receptions',
  'expenses',
  'inventories',
  'stock_movements',
] as const;

/** Ce que le seed crée (ou qu'une simple connexion laisse) : supprimé avec la boutique. */
const SEEDED_TABLES = [
  'units',
  'categories',
  'expense_categories',
  'users',
] as const;

/** Traces d'usage sans valeur (journaux, appareils, files de synchro) : supprimées aussi. */
const TRACE_TABLES = [
  'audit_logs',
  'anomalies',
  'sync_operations',
  'deleted_records',
  'devices',
] as const;

interface ShopRow {
  id: string;
  nom: string;
  profil: string;
  created_at: Date;
}

/** Le règlement du dépôt n'autorise que warn et error : le script écrit sur la sortie d'erreur. */
function say(message: string): void {
  console.warn(message);
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function fail(message: string): never {
  console.error(`Rien n'a été supprimé : ${message}`);
  process.exit(1);
}

/** Le serveur visé, sans identifiant ni mot de passe. */
function databaseHost(): string {
  const url = process.env['DATABASE_URL'] ?? '';
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return '(adresse illisible)';
  }
}

async function count(
  prisma: PrismaClient,
  table: string,
  shopId: string,
): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM "${table}" WHERE boutique_id = $1::uuid`,
    shopId,
  );
  return rows[0]?.n ?? 0;
}

async function usedTables(
  prisma: PrismaClient,
  shopId: string,
): Promise<{ table: string; n: number }[]> {
  const used: { table: string; n: number }[] = [];
  for (const table of BUSINESS_TABLES) {
    const n = await count(prisma, table, shopId);
    if (n > 0) used.push({ table, n });
  }
  return used;
}

async function listShops(prisma: PrismaClient): Promise<void> {
  const shops = await prisma.$queryRawUnsafe<ShopRow[]>(
    'SELECT id, nom, profil::text AS profil, created_at FROM boutiques ORDER BY created_at',
  );
  say(`\nBoutiques de la base ${databaseHost()} :\n`);
  for (const shop of shops) {
    const used = await usedTables(prisma, shop.id);
    const accounts = await prisma.$queryRawUnsafe<{ identifiant: string }[]>(
      'SELECT identifiant FROM users WHERE boutique_id = $1::uuid ORDER BY identifiant',
      shop.id,
    );
    const users = `${accounts.length} compte(s) : ${accounts.map((a) => a.identifiant).join(', ') || 'aucun'}`;
    const state =
      used.length === 0
        ? 'VIDE (peut être supprimée)'
        : `utilisée (${used.map((u) => `${u.table}: ${u.n}`).join(', ')})`;
    say(`  ${shop.id}`);
    say(
      `    « ${shop.nom} » · profil ${shop.profil} · créée le ${shop.created_at.toISOString().slice(0, 10)} · ${users} · ${state}\n`,
    );
  }
  say(
    'Pour en supprimer une vide : npm run boutique:supprimer-vide -- --boutique <id>\n',
  );
}

async function removeShop(
  prisma: PrismaClient,
  shopId: string,
  confirmed: boolean,
): Promise<void> {
  const shops = await prisma.$queryRawUnsafe<ShopRow[]>(
    'SELECT id, nom, profil::text AS profil, created_at FROM boutiques WHERE id = $1::uuid',
    shopId,
  );
  const shop = shops[0];
  if (shop === undefined) fail(`aucune boutique n'a l'identifiant ${shopId}.`);

  const total = await prisma.$queryRawUnsafe<{ n: number }[]>(
    'SELECT count(*)::int AS n FROM boutiques',
  );
  if ((total[0]?.n ?? 0) <= 1) {
    fail("c'est la seule boutique de la base : elle ne se supprime pas.");
  }
  const used = await usedTables(prisma, shopId);
  if (used.length > 0) {
    fail(
      `la boutique « ${shop.nom} » a servi (${used.map((u) => `${u.table}: ${u.n}`).join(', ')}). Ce script ne supprime que les boutiques vides.`,
    );
  }

  const users = await prisma.$queryRawUnsafe<{ identifiant: string }[]>(
    'SELECT identifiant FROM users WHERE boutique_id = $1::uuid ORDER BY identifiant',
    shopId,
  );
  say(`\nBase : ${databaseHost()}`);
  say(`Boutique « ${shop.nom} » (${shop.id}), profil ${shop.profil}, vide.`);
  say(
    `Comptes supprimés avec elle : ${users.map((u) => u.identifiant).join(', ') || 'aucun'}`,
  );
  for (const table of [...SEEDED_TABLES, ...TRACE_TABLES]) {
    say(`  ${table} : ${await count(prisma, table, shopId)} ligne(s)`);
  }
  if (!confirmed) {
    say(
      "\nAPERÇU : rien n'a été supprimé. Pour supprimer, relance la même commande avec --confirmer.\n",
    );
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      'DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE boutique_id = $1::uuid)',
      shopId,
    );
    for (const table of [...TRACE_TABLES, ...SEEDED_TABLES]) {
      await tx.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE boutique_id = $1::uuid`,
        shopId,
      );
    }
    await tx.$executeRawUnsafe(
      'DELETE FROM boutiques WHERE id = $1::uuid',
      shopId,
    );
  });
  say(`\nBoutique « ${shop.nom} » supprimée.\n`);
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const shopId = option('boutique');
    if (process.argv.includes('--lister') || shopId === undefined) {
      await listShops(prisma);
      return;
    }
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        shopId,
      )
    ) {
      fail(
        `« ${shopId} » n'est pas un identifiant de boutique (voir la liste).`,
      );
    }
    await removeShop(prisma, shopId, process.argv.includes('--confirmer'));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    `Rien n'a été supprimé : ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
