import { Prisma } from '@prisma/client';
import { StockLedger } from '../../stock/stock-ledger';
import { fromMilli, toMilli } from '../../stock/stock-ledger';
import { inventoryGap } from '../../stock/stock-rules';
import type { ValidateInput } from './inventories-repository.interface';

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

/**
 * Pour chaque produit de la session, ce qui a bougé depuis l'heure de son comptage (ventes,
 * réceptions, sorties…). Le stock à l'heure du comptage est le stock d'aujourd'hui moins cela.
 */
export async function movedSinceCounted(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  boutiqueId: string,
  inventoryId: string,
): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<
    { product_id: string; total: Prisma.Decimal }[]
  >`
    SELECT i."product_id", SUM(m."quantite") AS "total"
    FROM "inventory_items" i
    JOIN "stock_movements" m
      ON m."boutique_id" = ${boutiqueId}::uuid
      AND m."product_id" = i."product_id"
      AND m."occurred_at" > i."compte_le"
    WHERE i."inventory_id" = ${inventoryId}::uuid
    GROUP BY i."product_id"`;
  return new Map(rows.map((row) => [row.product_id, toNumber(row.total)]));
}

/**
 * Ce que le stock d'un produit doit devenir : la quantité comptée, plus ce qui a bougé
 * depuis le comptage. 40 comptés à 10 h puis 3 vendus à 11 h font 37, que la validation
 * arrive à midi ou mercredi.
 */
async function targetOf(
  tx: Prisma.TransactionClient,
  boutiqueId: string,
  item: { productId: string; compteLe: Date },
  counted: number,
): Promise<{ target: number; moved: number }> {
  const since = await tx.stockMovement.aggregate({
    where: {
      boutiqueId,
      productId: item.productId,
      occurredAt: { gt: item.compteLe },
    },
    _sum: { quantite: true },
  });
  const moved =
    since._sum.quantite === null ? 0 : toNumber(since._sum.quantite);
  const target = Math.max(0, fromMilli(toMilli(counted) + toMilli(moved)));
  return { target, moved };
}

/** Fige chaque ligne de l'inventaire et crée un mouvement INVENTAIRE par écart non nul. */
export async function applyCounts(
  tx: Prisma.TransactionClient,
  ledger: StockLedger,
  boutiqueId: string,
  id: string,
  items: readonly {
    id: string;
    productId: string;
    quantiteComptee: Prisma.Decimal;
    compteLe: Date;
  }[],
  input: ValidateInput,
): Promise<void> {
  for (const item of items) {
    const { target, moved } = await targetOf(
      tx,
      boutiqueId,
      item,
      toNumber(item.quantiteComptee),
    );
    const result = await ledger.recordCount(tx, {
      boutiqueId,
      productId: item.productId,
      quantiteComptee: target,
      type: 'INVENTAIRE',
      motif: 'COMPTAGE',
      refType: 'inventory',
      refId: id,
      userId: input.userId,
      occurredAt: input.now,
      ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
    });
    const gap = inventoryGap(
      result.stockAvant,
      target,
      Number(result.coutUnitaire),
    );
    await tx.inventoryItem.update({
      where: { id: item.id },
      data: {
        // Le stock à l'heure du comptage : c'est à lui que la quantité comptée se compare.
        quantiteTheorique: fromMilli(
          toMilli(result.stockAvant) - toMilli(moved),
        ),
        ecart: gap.ecart,
        valeurEcart: BigInt(gap.valeurEcart),
      },
    });
  }
}
