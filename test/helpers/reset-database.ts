import type { PrismaService } from '../../src/prisma/prisma.service';

/**
 * Vide la base avant un test e2e : toutes les boutiques et tout ce qui en
 * dépend (utilisateurs, unités, catégories, produits…), quel que soit le module.
 * `CASCADE` évite de maintenir une liste de tables à chaque nouveau module.
 *
 * Jamais sur Neon, ni sur une base qui contient des données à garder.
 */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "boutiques" CASCADE');
  // Ces tables ne sont pas reliées à `boutiques` par une clé étrangère : le CASCADE ne les vide pas.
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "anomalies", "sync_operations"',
  );
}
