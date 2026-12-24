import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { replacePurchase } from './purchase-replace';
import type {
  IPurchasesRepository,
  NewPurchase,
  NewPurchaseLine,
  PurchasableProduct,
  PurchaseDetailRow,
  PurchaseFilters,
  PurchaseReplacement,
  PurchaseRow,
  ReceptionStatusValue,
} from './purchases-repository.interface';
import {
  findReceivableItems,
  RECEIVE_TIMEOUT_MS,
  ReceptionWriter,
} from './reception-writer';

interface DbRow {
  id: string;
  numero: string;
  date_text: string;
  supplier_id: string | null;
  supplier_nom: string | null;
  fournisseur_libre: string | null;
  origine: string | null;
  total_text: string;
  paye_text: string;
  statut_reception: ReceptionStatusValue;
  produits: number;
  created_at: Date;
}

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

/** Ce qui est déjà payé sur un achat : les paiements qui lui sont rattachés. */
const PAID = Prisma.sql`COALESCE((SELECT SUM(sp."montant") FROM "supplier_payments" sp WHERE sp."purchase_id" = pu."id"), 0)`;

const escapeLike = (text: string): string =>
  text.replace(/[\\%_]/g, (c) => `\\${c}`);

function toRow(row: DbRow): PurchaseRow {
  return {
    id: row.id,
    numero: row.numero,
    date: row.date_text,
    supplier:
      row.supplier_id === null
        ? null
        : { id: row.supplier_id, nom: row.supplier_nom ?? '—' },
    fournisseurLibre: row.fournisseur_libre,
    origine: row.origine,
    totalMarchandise: BigInt(row.total_text),
    paye: BigInt(row.paye_text),
    statutReception: row.statut_reception,
    produits: row.produits,
    createdAt: row.created_at,
  };
}

@Injectable()
export class PrismaPurchasesRepository implements IPurchasesRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: ReceptionWriter,
  ) {}

  async list(
    boutiqueId: string,
    filters: PurchaseFilters,
  ): Promise<{ items: PurchaseRow[]; total: number }> {
    const base = this.base(boutiqueId, filters);
    const direction =
      filters.sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const where = this.paymentFilter(filters);
    const [rows, counted] = await Promise.all([
      this.prisma.$queryRaw<DbRow[]>(Prisma.sql`
        SELECT t.* FROM (${base}) t ${where}
        ORDER BY t."date" ${direction}, t."numero" ${direction}
        LIMIT ${filters.take} OFFSET ${filters.skip}`),
      this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
        SELECT COUNT(*)::int AS total FROM (${base}) t ${where}`),
    ]);
    return { items: rows.map(toRow), total: counted[0]?.total ?? 0 };
  }

  async findById(
    id: string,
    boutiqueId: string,
  ): Promise<PurchaseDetailRow | null> {
    const rows = await this.prisma.$queryRaw<DbRow[]>(Prisma.sql`
      SELECT t.* FROM (${this.base(boutiqueId, {})}) t WHERE t."id" = ${id}::uuid`);
    const row = rows[0];
    if (row === undefined) {
      return null;
    }
    const purchase = await this.prisma.purchase.findFirst({
      where: { id, boutiqueId },
      include: {
        items: {
          include: {
            product: { select: { nom: true, unit: { select: { nom: true } } } },
            packaging: { select: { nom: true } },
          },
          orderBy: { id: 'asc' },
        },
        payments: { orderBy: { occurredAt: 'asc' } },
        receptions: {
          orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
          include: {
            items: {
              include: { product: { select: { nom: true } } },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });
    if (purchase === null) {
      return null;
    }
    const author = await this.prisma.user.findFirst({
      where: { id: purchase.userId, boutiqueId },
      select: { nom: true },
    });
    return {
      ...toRow(row),
      notes: purchase.notes,
      creePar: author?.nom ?? '—',
      lignes: purchase.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        nom: item.product.nom,
        unite: item.product.unit.nom,
        conditionnement: item.packaging?.nom ?? null,
        nbConditionnements: toNumber(item.nbConditionnements),
        quantiteBaseParCond: toNumber(item.quantiteBaseParCond),
        quantite: toNumber(item.quantite),
        quantiteRecue: toNumber(item.quantiteRecue),
        coutTotal: item.coutTotal,
        coutUnitaire: item.coutUnitaire,
      })),
      paiements: purchase.payments.map((payment) => ({
        id: payment.id,
        montant: payment.montant,
        moyen: payment.moyen,
        occurredAt: payment.occurredAt,
      })),
      receptions: purchase.receptions.map((reception) => ({
        id: reception.id,
        date: reception.date.toISOString().slice(0, 10),
        frais: reception.frais,
        lignes: reception.items.map((item) => ({
          productId: item.productId,
          nom: item.product.nom,
          quantite: toNumber(item.quantite),
          datePeremption:
            item.datePeremption?.toISOString().slice(0, 10) ?? null,
          coutRevientUnitaire: item.coutRevientUnitaire,
        })),
      })),
    };
  }

  findSupplier(id: string, boutiqueId: string) {
    return this.prisma.supplier.findFirst({
      where: { id, boutiqueId },
      select: { id: true, actif: true },
    });
  }

  async findProducts(
    boutiqueId: string,
    productIds: string[],
  ): Promise<PurchasableProduct[]> {
    const products = await this.prisma.product.findMany({
      where: { boutiqueId, id: { in: productIds } },
      select: {
        id: true,
        actif: true,
        unit: { select: { nom: true, decimale: true } },
        packagings: {
          select: { id: true, nom: true, quantiteBase: true, actif: true },
        },
      },
    });
    return products.map((product) => ({
      ...product,
      packagings: product.packagings.map((packaging) => ({
        ...packaging,
        quantiteBase: toNumber(packaging.quantiteBase),
      })),
    }));
  }

  create(boutiqueId: string, input: NewPurchase): Promise<{ id: string }> {
    return this.prisma.$transaction(
      async (tx) => {
        // Un verrou par boutique : deux achats simultanés reçoivent deux numéros différents.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`purchase:${boutiqueId}`}))`;
        const count = await tx.purchase.count({ where: { boutiqueId } });
        const id = input.id ?? randomUUID();
        await tx.purchase.create({
          data: {
            id,
            boutiqueId,
            numero: `ACH-${String(count + 1).padStart(4, '0')}`,
            supplierId: input.supplierId,
            fournisseurLibre: input.fournisseurLibre,
            date: new Date(`${input.date}T00:00:00Z`),
            totalMarchandise: input.totalMarchandise,
            notes: input.notes,
            origine: input.origine ?? null,
            userId: input.userId,
            deviceId: input.deviceId,
            occurredAt: input.now,
          },
        });
        const lines = input.lignes.map((line) => ({
          ...line,
          id: line.id ?? randomUUID(),
        }));
        await tx.purchaseItem.createMany({
          data: lines.map((line) => ({
            id: line.id,
            purchaseId: id,
            productId: line.productId,
            packagingId: line.packagingId,
            nbConditionnements: line.nbConditionnements,
            quantiteBaseParCond: line.quantiteBaseParCond,
            quantite: line.quantite,
            coutTotal: line.coutTotal,
            coutUnitaire: line.coutUnitaire,
          })),
        });
        if (input.paiement !== null) {
          await tx.supplierPayment.create({
            data: {
              id: randomUUID(),
              boutiqueId,
              supplierId: input.supplierId,
              purchaseId: id,
              montant: input.paiement.montant,
              moyen: input.paiement.moyen,
              userId: input.userId,
              deviceId: input.deviceId,
              occurredAt: input.now,
            },
          });
        }
        if (input.supplierId !== null) {
          await tx.product.updateMany({
            where: {
              boutiqueId,
              id: { in: lines.map((line) => line.productId) },
            },
            data: { supplierId: input.supplierId },
          });
        }
        if (input.reception !== null) {
          await this.receiveAll(tx, boutiqueId, id, input, lines);
        }
        return { id };
      },
      { maxWait: 10_000, timeout: RECEIVE_TIMEOUT_MS },
    );
  }

  replace(
    boutiqueId: string,
    id: string,
    input: PurchaseReplacement,
  ): Promise<void> {
    return replacePurchase(this.prisma, boutiqueId, id, input);
  }

  /** La marchandise est déjà là : tout est reçu, à la date de l'achat. */
  private async receiveAll(
    tx: Prisma.TransactionClient,
    boutiqueId: string,
    purchaseId: string,
    input: NewPurchase,
    lines: (NewPurchaseLine & { id: string })[],
  ): Promise<void> {
    const items = await findReceivableItems(tx, boutiqueId, purchaseId);
    await this.writer.write(
      tx,
      {
        boutiqueId,
        purchaseId,
        receptionId: randomUUID(),
        input: {
          date: input.date,
          frais: input.reception?.frais ?? 0,
          lignes: lines.map((line) => ({
            purchaseItemId: line.id,
            quantite: line.quantite,
            datePeremption: line.datePeremption,
          })),
          userId: input.userId,
          deviceId: input.deviceId,
          now: input.now,
        },
      },
      new Map(items.map((item) => [item.id, item])),
    );
  }

  /** Les achats de la boutique avec leur fournisseur, ce qui est payé et le nombre de lignes. */
  private base(
    boutiqueId: string,
    filters: Partial<PurchaseFilters>,
  ): Prisma.Sql {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`pu."boutique_id" = ${boutiqueId}::uuid`,
    ];
    if (filters.supplierId !== undefined) {
      conditions.push(
        Prisma.sql`pu."supplier_id" = ${filters.supplierId}::uuid`,
      );
    }
    if (filters.statutReception !== undefined) {
      conditions.push(
        Prisma.sql`pu."statut_reception"::text = ${filters.statutReception}`,
      );
    }
    if (filters.from !== undefined) {
      conditions.push(Prisma.sql`pu."date" >= ${filters.from}::date`);
    }
    if (filters.to !== undefined) {
      conditions.push(Prisma.sql`pu."date" <= ${filters.to}::date`);
    }
    const search = filters.search?.trim();
    if (search !== undefined && search !== '') {
      const like = `%${escapeLike(search)}%`;
      conditions.push(Prisma.sql`(
        pu."numero" ILIKE ${like}
        OR pu."fournisseur_libre" ILIKE ${like}
        OR su."nom" ILIKE ${like}
        OR EXISTS (
          SELECT 1 FROM "purchase_items" pi
          JOIN "products" p ON p."id" = pi."product_id"
          WHERE pi."purchase_id" = pu."id" AND p."nom" ILIKE ${like}
        )
      )`);
    }
    return Prisma.sql`
      SELECT pu."id", pu."numero", pu."date", to_char(pu."date", 'YYYY-MM-DD') AS "date_text",
             pu."supplier_id", su."nom" AS "supplier_nom", pu."fournisseur_libre", pu."origine",
             pu."total_marchandise" AS "total", pu."total_marchandise"::text AS "total_text",
             ${PAID} AS "paye", ${PAID}::text AS "paye_text",
             pu."statut_reception"::text AS "statut_reception",
             (SELECT COUNT(*) FROM "purchase_items" pi WHERE pi."purchase_id" = pu."id")::int AS "produits",
             pu."created_at"
      FROM "purchases" pu
      LEFT JOIN "suppliers" su ON su."id" = pu."supplier_id"
      WHERE ${Prisma.join(conditions, ' AND ')}`;
  }

  private paymentFilter(
    filters: Pick<PurchaseFilters, 'statutPaiement'>,
  ): Prisma.Sql {
    switch (filters.statutPaiement) {
      case 'PAYE':
        return Prisma.sql`WHERE t."paye" >= t."total"`;
      case 'PARTIEL':
        return Prisma.sql`WHERE t."paye" > 0 AND t."paye" < t."total"`;
      case 'NON_PAYE':
        return Prisma.sql`WHERE t."paye" <= 0 AND t."total" > 0`;
      default:
        return Prisma.empty;
    }
  }
}
