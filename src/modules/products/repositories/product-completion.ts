import type { Prisma } from '@prisma/client';

/**
 * Une fiche devenue complète (prix d'achat connu, seuil donné) sort de « À compléter »
 * sans que le patron ait à la marquer « vu » (ADR 0011).
 */
export async function clearIfComplete(
  tx: Prisma.TransactionClient,
  boutiqueId: string,
  productId: string,
): Promise<void> {
  await tx.product.updateMany({
    where: {
      id: productId,
      boutiqueId,
      aCompleter: true,
      coutConnu: true,
      seuilAlerte: { gt: 0 },
    },
    data: { aCompleter: false },
  });
}
