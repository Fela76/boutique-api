import { Prisma } from '@prisma/client';
import { StockLedger } from '../../stock/stock-ledger';
import { fromMilli, toMilli } from '../../stock/stock-ledger';
import { inventoryGap } from '../../stock/stock-rules';
import type { ValidateInput } from './inventories-repository.interface';

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

/**
 * Ce que le stock d'un produit doit devenir. Pour un comptage arrivé après coup
 * (`depuisComptage`), ce qui a bougé depuis l'heure du comptage est rajouté : 40 comptés
 * à 10 h puis 3 vendus à 11 h font 37, même si la validation n'arrive que mercredi.
 */
async function targetOf(
  tx: Prisma.TransactionClient,
  boutiqueId: string,
  item: { productId: string; compteLe: Date },
  counted: number,
  input: ValidateInput,
): Promise<number> {
  if (input.depuisComptage !== true) return counted;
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
  return Math.max(0, fromMilli(toMilli(counted) + toMilli(moved)));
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
    const target = await targetOf(
      tx,
      boutiqueId,
      item,
      toNumber(item.quantiteComptee),
      input,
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
        quantiteTheorique: result.stockAvant,
        ecart: gap.ecart,
        valeurEcart: BigInt(gap.valeurEcart),
      },
    });
  }
}
