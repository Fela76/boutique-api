import { Prisma } from '@prisma/client';
import type { StockState } from './stock-rules';

/**
 * Même règle que `stockState()` de `stock-rules.ts`, exprimée en SQL pour
 * filtrer une liste. À employer avec `products p` et `product_stock s`
 * (jointure gauche : pas de ligne de stock = 0).
 */
export function stockStateCondition(state: StockState): Prisma.Sql {
  const quantite = Prisma.sql`COALESCE(s."quantite", 0)`;
  switch (state) {
    case 'NEGATIF':
      return Prisma.sql`${quantite} < 0`;
    case 'EPUISE':
      return Prisma.sql`${quantite} = 0`;
    case 'FAIBLE':
      return Prisma.sql`${quantite} > 0 AND ${quantite} <= p."seuil_alerte"`;
    case 'NORMAL':
      return Prisma.sql`${quantite} > p."seuil_alerte"`;
  }
}
