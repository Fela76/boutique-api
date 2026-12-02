import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  IPaymentsRepository,
  PayPurchaseOutcome,
  PaymentInput,
  PaymentShare,
  PaySupplierOutcome,
} from './payments-repository.interface';

interface Open {
  id: string;
  numero: string;
  reste: bigint;
}

@Injectable()
export class PrismaPaymentsRepository implements IPaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  payPurchase(
    boutiqueId: string,
    purchaseId: string,
    input: PaymentInput,
  ): Promise<PayPurchaseOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { supplier_id: string | null; total: string }[]
      >`
        SELECT "supplier_id", "total_marchandise"::text AS "total"
        FROM "purchases"
        WHERE "id" = ${purchaseId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
        FOR UPDATE`;
      const purchase = rows[0];
      if (purchase === undefined) {
        return { kind: 'notFound' } as const;
      }
      const paid = await tx.$queryRaw<{ paid: string }[]>`
        SELECT COALESCE(SUM("montant"), 0)::text AS "paid"
        FROM "supplier_payments" WHERE "purchase_id" = ${purchaseId}::uuid`;
      const resteDu = BigInt(purchase.total) - BigInt(paid[0]?.paid ?? '0');
      if (input.montant > resteDu) {
        return {
          kind: 'exceeds',
          resteDu: resteDu < 0n ? 0n : resteDu,
        } as const;
      }
      await this.insert(
        tx,
        boutiqueId,
        purchase.supplier_id,
        purchaseId,
        input.montant,
        input,
      );
      return { kind: 'paid' } as const;
    });
  }

  paySupplier(
    boutiqueId: string,
    supplierId: string,
    input: PaymentInput,
  ): Promise<PaySupplierOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "suppliers"
        WHERE "id" = ${supplierId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
        FOR UPDATE`;
      if (supplier.length === 0) {
        return { kind: 'notFound' } as const;
      }
      // Les achats du fournisseur, du plus ancien au plus récent, verrouillés dans cet ordre.
      const open = await tx.$queryRaw<
        { id: string; numero: string; reste: string }[]
      >`
        SELECT pu."id", pu."numero",
               (pu."total_marchandise" - COALESCE((
                 SELECT SUM(sp."montant") FROM "supplier_payments" sp
                 WHERE sp."purchase_id" = pu."id"), 0))::text AS "reste"
        FROM "purchases" pu
        WHERE pu."supplier_id" = ${supplierId}::uuid AND pu."boutique_id" = ${boutiqueId}::uuid
        ORDER BY pu."date" ASC, pu."numero" ASC
        FOR UPDATE OF pu`;
      const purchases: Open[] = open
        .map((row) => ({
          id: row.id,
          numero: row.numero,
          reste: BigInt(row.reste),
        }))
        .filter((row) => row.reste > 0n);

      const dette = await this.debt(tx, supplierId);
      if (input.montant > dette) {
        return { kind: 'exceeds', resteDu: dette } as const;
      }

      const repartition: PaymentShare[] = [];
      let left = input.montant;
      for (const purchase of purchases) {
        if (left === 0n) break;
        const part = left < purchase.reste ? left : purchase.reste;
        await this.insert(tx, boutiqueId, supplierId, purchase.id, part, input);
        repartition.push({
          purchaseId: purchase.id,
          numero: purchase.numero,
          montant: part,
        });
        left -= part;
      }
      if (left > 0n) {
        await this.insert(tx, boutiqueId, supplierId, null, left, input);
        repartition.push({ purchaseId: null, numero: null, montant: left });
      }
      return { kind: 'paid', repartition } as const;
    });
  }

  /** Ce qu'on doit au fournisseur : même règle que la liste des fournisseurs (achats − paiements), jamais négatif. */
  private async debt(
    tx: Prisma.TransactionClient,
    supplierId: string,
  ): Promise<bigint> {
    const rows = await tx.$queryRaw<{ dette: string }[]>`
      SELECT GREATEST(
        COALESCE((SELECT SUM(pu."total_marchandise") FROM "purchases" pu WHERE pu."supplier_id" = ${supplierId}::uuid), 0)
        - COALESCE((
            SELECT SUM(sp."montant")
            FROM "supplier_payments" sp
            LEFT JOIN "purchases" pp ON pp."id" = sp."purchase_id"
            WHERE COALESCE(sp."supplier_id", pp."supplier_id") = ${supplierId}::uuid
          ), 0),
        0)::text AS "dette"`;
    return BigInt(rows[0]?.dette ?? '0');
  }

  private async insert(
    tx: Prisma.TransactionClient,
    boutiqueId: string,
    supplierId: string | null,
    purchaseId: string | null,
    montant: bigint,
    input: PaymentInput,
  ): Promise<void> {
    await tx.supplierPayment.create({
      data: {
        id: randomUUID(),
        boutiqueId,
        supplierId,
        purchaseId,
        montant,
        moyen: input.moyen,
        userId: input.userId,
        deviceId: input.deviceId,
        occurredAt: input.now,
      },
    });
  }
}
