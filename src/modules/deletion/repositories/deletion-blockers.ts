import type { PrismaService } from '../../../prisma/prisma.service';
import type { Blocker, DeletableKind } from './deletion-repository.interface';

const only = (what: string, count: number): Blocker[] =>
  count > 0 ? [{ what, count }] : [];

type Counter = (
  p: PrismaService,
  boutiqueId: string,
  id: string,
) => Promise<Blocker[]>;

/** Pour chaque sorte de fiche : ce qui empêche de la supprimer (son historique). */
const COUNTERS: Record<DeletableKind, Counter> = {
  category: async (p, boutiqueId, id) =>
    only(
      'produits',
      await p.product.count({ where: { boutiqueId, categoryId: id } }),
    ),
  customer: async (p, boutiqueId, id) => [
    ...only(
      'ventes',
      await p.sale.count({ where: { boutiqueId, customerId: id } }),
    ),
    ...only(
      'remboursements',
      await p.customerPayment.count({ where: { boutiqueId, customerId: id } }),
    ),
  ],
  supplier: async (p, boutiqueId, id) => [
    ...only(
      'achats',
      await p.purchase.count({ where: { boutiqueId, supplierId: id } }),
    ),
    ...only(
      'paiements',
      await p.supplierPayment.count({ where: { boutiqueId, supplierId: id } }),
    ),
  ],
  product: async (p, boutiqueId, id) => {
    const where = { productId: id };
    return [
      ...only(
        'mouvements de stock',
        await p.stockMovement.count({ where: { boutiqueId, ...where } }),
      ),
      ...only('lignes de vente', await p.saleItem.count({ where })),
      ...only('lignes d’achat', await p.purchaseItem.count({ where })),
      ...only('inventaires', await p.inventoryItem.count({ where })),
    ];
  },
  expenseCategory: async (p, boutiqueId, id) =>
    only(
      'dépenses',
      await p.expense.count({ where: { boutiqueId, categoryId: id } }),
    ),
  purchase: async (p, boutiqueId, id) => [
    ...only(
      'réceptions',
      await p.purchaseReception.count({
        where: { boutiqueId, purchaseId: id },
      }),
    ),
    ...only(
      'paiements',
      await p.supplierPayment.count({ where: { boutiqueId, purchaseId: id } }),
    ),
  ],
  expense: () => Promise.resolve([]),
  device: async (p, boutiqueId, id) => {
    const where = { boutiqueId, deviceId: id };
    return [
      ...only('ventes', await p.sale.count({ where })),
      ...only('mouvements de stock', await p.stockMovement.count({ where })),
      ...only('achats', await p.purchase.count({ where })),
      ...only('dépenses', await p.expense.count({ where })),
      ...only('remboursements', await p.customerPayment.count({ where })),
      ...only(
        'paiements fournisseurs',
        await p.supplierPayment.count({ where }),
      ),
      ...only('réceptions', await p.purchaseReception.count({ where })),
      ...only('opérations envoyées', await p.syncOperation.count({ where })),
    ];
  },
  user: async (p, boutiqueId, id) => {
    const where = { boutiqueId, userId: id };
    return [
      ...only('ventes', await p.sale.count({ where })),
      ...only('mouvements de stock', await p.stockMovement.count({ where })),
      ...only('achats', await p.purchase.count({ where })),
      ...only('dépenses', await p.expense.count({ where })),
      ...only('remboursements', await p.customerPayment.count({ where })),
      ...only(
        'paiements fournisseurs',
        await p.supplierPayment.count({ where }),
      ),
      ...only('réceptions', await p.purchaseReception.count({ where })),
      ...only(
        'changements de prix',
        await p.productPriceHistory.count({ where: { userId: id } }),
      ),
      ...only(
        'inventaires',
        await p.inventory.count({ where: { boutiqueId, creeParId: id } }),
      ),
    ];
  },
};

export function findBlockers(
  prisma: PrismaService,
  boutiqueId: string,
  kind: DeletableKind,
  id: string,
): Promise<Blocker[]> {
  return COUNTERS[kind](prisma, boutiqueId, id);
}
