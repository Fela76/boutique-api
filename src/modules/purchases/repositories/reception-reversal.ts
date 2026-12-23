import { Prisma } from '@prisma/client';
import { receptionStatus } from '../reception-status';

const toMilli = (value: Prisma.Decimal): number =>
  Math.round(Number(value.toString()) * 1000);

export interface ReversedReception {
  boutiqueId: string;
  purchaseId: string;
  productId: string;
  /** Quantité du mouvement annulé, en unité de base. */
  quantite: Prisma.Decimal;
  movementId: string;
}

/**
 * Annuler le mouvement d'une réception remet la marchandise « à recevoir » sur son achat
 * (RG-14, RG-25) : sinon l'achat dit « reçu » alors que le stock ne l'a plus. Le coût de
 * revient repart de la dernière réception qui tient encore (RG-06).
 */
export async function undoPurchaseReception(
  tx: Prisma.TransactionClient,
  input: ReversedReception,
): Promise<void> {
  const { boutiqueId, purchaseId, productId } = input;
  // Même verrou que la réception : les deux ne se croisent pas.
  await tx.$queryRaw`
    SELECT "id" FROM "purchases"
    WHERE "id" = ${purchaseId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
    FOR UPDATE`;
  const where = { purchaseId, purchase: { boutiqueId } };
  const lines = await tx.purchaseItem.findMany({
    where: { ...where, productId },
  });
  let left = toMilli(input.quantite);
  for (const line of lines) {
    const taken = Math.min(left, toMilli(line.quantiteRecue));
    if (taken <= 0) continue;
    await tx.purchaseItem.updateMany({
      where: { ...where, id: line.id },
      data: { quantiteRecue: { decrement: taken / 1000 } },
    });
    left -= taken;
  }
  const after = await tx.purchaseItem.findMany({ where });
  await tx.purchase.updateMany({
    where: { id: purchaseId, boutiqueId },
    data: {
      statutReception: receptionStatus(
        after.map((item) => ({
          quantite: toMilli(item.quantite) / 1000,
          quantiteRecue: toMilli(item.quantiteRecue) / 1000,
        })),
      ),
    },
  });
  const previous = await tx.stockMovement.findFirst({
    where: {
      boutiqueId,
      productId,
      type: 'RECEPTION',
      annulePar: null,
      id: { not: input.movementId },
    },
    orderBy: { occurredAt: 'desc' },
  });
  if (previous?.coutUnitaire != null) {
    await tx.product.updateMany({
      where: { id: productId, boutiqueId },
      data: { coutRevient: previous.coutUnitaire },
    });
  }
}
