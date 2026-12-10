import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  assertReceivable,
  ReceptionError,
  remainingQuantity,
} from '../reception-status';
import type {
  IReceptionsRepository,
  ReceiveInput,
  ReceiveOutcome,
} from './receptions-repository.interface';
import {
  findReceivableItems,
  RECEIVE_TIMEOUT_MS,
  ReceptionWriter,
  toNumber,
  type ItemWithProduct,
} from './reception-writer';

@Injectable()
export class PrismaReceptionsRepository implements IReceptionsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: ReceptionWriter,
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
        const items = await findReceivableItems(tx, boutiqueId, purchaseId);
        const byId = new Map(items.map((item) => [item.id, item]));
        const refusal = this.check(input, byId);
        if (refusal !== null) {
          return refusal;
        }
        const receptionId = await this.writer.write(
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
}
