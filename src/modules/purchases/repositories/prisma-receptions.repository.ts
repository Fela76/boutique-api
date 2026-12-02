import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { StockLedger } from '../../stock/stock-ledger';
import { allocateReceptionFees } from '../cost-allocation';
import {
  assertReceivable,
  ReceptionError,
  receptionStatus,
  remainingQuantity,
} from '../reception-status';
import type {
  IReceptionsRepository,
  ReceiveInput,
  ReceiveOutcome,
} from './receptions-repository.interface';

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());
const asDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** Recevoir plusieurs centaines de lignes dépasse les 5 secondes qu'une transaction Prisma accorde d'habitude. */
const RECEIVE_TIMEOUT_MS = 120_000;

type ItemWithProduct = Prisma.PurchaseItemGetPayload<{
  include: {
    product: {
      select: {
        nom: true;
        datePeremption: true;
        unit: { select: { nom: true; decimale: true } };
      };
    };
  };
}>;

interface Context {
  boutiqueId: string;
  purchaseId: string;
  receptionId: string;
  input: ReceiveInput;
}

interface ReceivedLine {
  purchaseItemId: string;
  quantite: number;
  datePeremption: string | null;
  /** Coût de revient d'une unité de base, frais compris. */
  cout: number;
  item: ItemWithProduct;
}

@Injectable()
export class PrismaReceptionsRepository implements IReceptionsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  receive(
    boutiqueId: string,
    purchaseId: string,
    input: ReceiveInput,
  ): Promise<ReceiveOutcome> {
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "purchases"
          WHERE "id" = ${purchaseId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
          FOR UPDATE`;
        if (locked.length === 0) {
          return { kind: 'notFound' } as const;
        }
        const items = await tx.purchaseItem.findMany({
          where: { purchaseId, purchase: { boutiqueId } },
          include: {
            product: {
              select: {
                nom: true,
                datePeremption: true,
                unit: { select: { nom: true, decimale: true } },
              },
            },
          },
        });
        const byId = new Map(items.map((item) => [item.id, item]));
        const refusal = this.check(input, byId);
        if (refusal !== null) {
          return refusal;
        }
        const receptionId = await this.apply(
          tx,
          {
            boutiqueId,
            purchaseId,
            receptionId: randomUUID(),
            input,
          },
          byId,
        );
        return { kind: 'received', receptionId } as const;
      },
      { maxWait: 10_000, timeout: RECEIVE_TIMEOUT_MS },
    );
  }

  /** Écrit la réception, ses lignes, le stock, les coûts de revient et l'état de l'achat. */
  private async apply(
    tx: Prisma.TransactionClient,
    context: Context,
    byId: Map<string, ItemWithProduct>,
  ): Promise<string> {
    const { boutiqueId, purchaseId, receptionId, input } = context;
    const lines = input.lignes.map((line) => ({
      ...line,
      item: byId.get(line.purchaseItemId) as ItemWithProduct,
    }));
    const allocated = allocateReceptionFees(
      lines.map((line) => ({
        quantite: line.quantite,
        coutUnitaire: Number(line.item.coutUnitaire),
      })),
      input.frais,
    );
    await tx.purchaseReception.create({
      data: {
        id: receptionId,
        boutiqueId,
        purchaseId,
        date: asDate(input.date),
        frais: BigInt(input.frais),
        userId: input.userId,
        deviceId: input.deviceId,
      },
    });
    // Toujours dans le même ordre : deux achats ne s'attendent jamais l'un l'autre.
    const ordered: ReceivedLine[] = lines
      .map((line, index) => ({
        ...line,
        cout: allocated[index]?.coutRevientUnitaire ?? 0,
      }))
      .sort((a, b) => a.item.productId.localeCompare(b.item.productId));
    for (const line of ordered) {
      await this.receiveLine(tx, context, line);
    }
    const after = await tx.purchaseItem.findMany({
      where: { purchaseId, purchase: { boutiqueId } },
    });
    await tx.purchase.updateMany({
      where: { id: purchaseId, boutiqueId },
      data: {
        statutReception: receptionStatus(
          after.map((item) => ({
            quantite: toNumber(item.quantite),
            quantiteRecue: toNumber(item.quantiteRecue),
          })),
        ),
      },
    });
    return receptionId;
  }

  /** Les règles qui refusent la réception avant d'écrire quoi que ce soit : ligne inconnue, décimale, trop reçu. */
  private check(
    input: ReceiveInput,
    byId: Map<string, ItemWithProduct>,
  ): ReceiveOutcome | null {
    for (const line of input.lignes) {
      const item = byId.get(line.purchaseItemId);
      if (item === undefined) {
        return { kind: 'unknownLine', purchaseItemId: line.purchaseItemId };
      }
      if (!item.product.unit.decimale && !Number.isInteger(line.quantite)) {
        return { kind: 'decimal', unit: item.product.unit.nom };
      }
      const ordered = {
        quantite: toNumber(item.quantite),
        quantiteRecue: toNumber(item.quantiteRecue),
      };
      try {
        assertReceivable(ordered, line.quantite);
      } catch (error) {
        if (error instanceof ReceptionError) {
          return {
            kind: 'exceeds',
            purchaseItemId: item.id,
            restant: remainingQuantity(ordered),
            nom: item.product.nom,
          };
        }
        throw error;
      }
    }
    return null;
  }

  private async receiveLine(
    tx: Prisma.TransactionClient,
    context: Context,
    line: ReceivedLine,
  ): Promise<void> {
    const { boutiqueId, purchaseId, receptionId, input } = context;
    await tx.purchaseReceptionItem.create({
      data: {
        id: randomUUID(),
        receptionId,
        purchaseItemId: line.purchaseItemId,
        productId: line.item.productId,
        quantite: line.quantite,
        datePeremption:
          line.datePeremption === null ? null : asDate(line.datePeremption),
        coutRevientUnitaire: BigInt(line.cout),
      },
    });
    await tx.purchaseItem.updateMany({
      where: { id: line.purchaseItemId, purchase: { boutiqueId } },
      data: { quantiteRecue: { increment: line.quantite } },
    });
    // Le stock n'augmente qu'ici, de ce qui est reçu (RG-14), au coût de revient de cette réception.
    await this.ledger.record(tx, {
      boutiqueId,
      productId: line.item.productId,
      type: 'RECEPTION',
      quantite: line.quantite,
      coutUnitaire: BigInt(line.cout),
      refType: 'purchase',
      refId: purchaseId,
      userId: input.userId,
      occurredAt: input.now,
      ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
    });
    await tx.product.updateMany({
      where: { id: line.item.productId, boutiqueId },
      data: {
        coutRevient: BigInt(line.cout),
        ...this.expiry(
          line.item.product.datePeremption,
          line.datePeremption,
          input.now,
        ),
      },
    });
  }

  /**
   * La date de péremption du produit sert à l'alerte « bientôt périmé » : on garde la
   * plus proche parmi celles qui ne sont pas déjà passées (pas de suivi par lot en V1).
   */
  private expiry(
    current: Date | null,
    received: string | null,
    now: Date,
  ): { datePeremption?: Date } {
    if (received === null) {
      return {};
    }
    const next = asDate(received);
    const today = asDate(now.toISOString().slice(0, 10));
    if (current === null || current < today || next < current) {
      return { datePeremption: next };
    }
    return {};
  }
}
