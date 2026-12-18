import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import { StockLedger } from '../../stock/stock-ledger';
import type {
  CancelInput,
  CancelOutcome,
  ISalesAdminRepository,
  SaleListFilters,
  SaleListRow,
  SaleSort,
  SalesTotals,
} from './sales-admin-repository.interface';

/** La période : de `from` à `to`, inclus. */
function periodFilter(filters: SaleListFilters): Prisma.SaleWhereInput {
  if (filters.from === undefined && filters.to === undefined) {
    return {};
  }
  return {
    occurredAt: {
      ...(filters.from !== undefined ? { gte: filters.from } : {}),
      ...(filters.to !== undefined ? { lte: filters.to } : {}),
    },
  };
}

/** Comptant ou crédit, total minimum et maximum. */
function moneyFilter(filters: SaleListFilters): Prisma.SaleWhereInput {
  const bounded =
    filters.minTotal !== undefined || filters.maxTotal !== undefined;
  return {
    ...(filters.type === 'CREDIT' ? { resteDu: { gt: 0n } } : {}),
    ...(filters.type === 'COMPTANT' ? { resteDu: 0n } : {}),
    ...(bounded
      ? {
          total: {
            ...(filters.minTotal !== undefined
              ? { gte: BigInt(filters.minTotal) }
              : {}),
            ...(filters.maxTotal !== undefined
              ? { lte: BigInt(filters.maxTotal) }
              : {}),
          },
        }
      : {}),
  };
}

/** Numéro de reçu, nom du client ou d'un produit vendu. */
function searchFilter(filters: SaleListFilters): Prisma.SaleWhereInput {
  const search = filters.search?.trim();
  if (search === undefined || search === '') {
    return {};
  }
  const contains = { contains: search, mode: 'insensitive' as const };
  return {
    OR: [
      { numero: contains },
      { customer: { is: { nom: contains } } },
      { items: { some: { nomProduit: contains } } },
    ],
  };
}

/** Les filtres de la liste, sans la boutique : elle est toujours écrite en littéral dans chaque requête. */
function filterOf(filters: SaleListFilters): Prisma.SaleWhereInput {
  return {
    ...(filters.userId !== undefined ? { userId: filters.userId } : {}),
    ...(filters.statut !== undefined ? { statut: filters.statut } : {}),
    ...(filters.deviceId !== undefined ? { deviceId: filters.deviceId } : {}),
    ...(filters.customerId !== undefined
      ? { customerId: filters.customerId }
      : {}),
    ...(filters.moyen !== undefined
      ? { payments: { some: { moyen: filters.moyen } } }
      : {}),
    ...periodFilter(filters),
    ...moneyFilter(filters),
    ...itemsFilter(filters),
    ...searchFilter(filters),
  };
}

/** Les filtres qui portent sur les lignes de la vente : produit scanné, catégorie. */
function itemsFilter(filters: SaleListFilters): Prisma.SaleWhereInput {
  if (filters.productId === undefined && filters.categoryId === undefined) {
    return {};
  }
  return {
    items: {
      some: {
        ...(filters.productId !== undefined
          ? { productId: filters.productId }
          : {}),
        ...(filters.categoryId !== undefined
          ? { product: { categoryId: filters.categoryId } }
          : {}),
      },
    },
  };
}

@Injectable()
export class PrismaSalesAdminRepository implements ISalesAdminRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  async list(
    boutiqueId: string,
    filters: SaleListFilters,
    page: { skip: number; take: number },
    sort: SaleSort = { by: 'date', order: 'desc' },
  ): Promise<{ items: SaleListRow[]; total: number }> {
    const filter = filterOf(filters);
    const [sales, total] = await Promise.all([
      this.prisma.sale.findMany({
        where: { boutiqueId, AND: [filter] },
        orderBy: [
          sort.by === 'total'
            ? { total: sort.order }
            : { occurredAt: sort.order },
          { id: 'asc' },
        ],
        skip: page.skip,
        take: page.take,
        include: {
          customer: { select: { nom: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.sale.count({ where: { boutiqueId, AND: [filter] } }),
    ]);
    const sellers = await this.prisma.user.findMany({
      where: {
        boutiqueId,
        id: { in: [...new Set(sales.map((s) => s.userId))] },
      },
      select: { id: true, nom: true },
    });
    const names = new Map(sellers.map((u) => [u.id, u.nom]));
    return {
      items: sales.map((sale) => ({
        id: sale.id,
        numero: sale.numero,
        statut: sale.statut,
        occurredAt: sale.occurredAt,
        vendeur: names.get(sale.userId) ?? '—',
        client: sale.customer?.nom ?? null,
        clientId: sale.customerId,
        articles: sale._count.items,
        total: sale.total,
        montantRegle: sale.montantRegle,
        resteDu: sale.resteDu,
      })),
      total,
    };
  }

  async shopName(boutiqueId: string): Promise<string> {
    const shop = await this.prisma.boutique.findFirst({
      where: { id: boutiqueId },
      select: { nom: true },
    });
    return shop?.nom ?? 'Boutik';
  }

  async summary(
    boutiqueId: string,
    filters: SaleListFilters,
  ): Promise<SalesTotals> {
    const result = await this.prisma.sale.aggregate({
      where: { boutiqueId, statut: 'VALIDEE', AND: [filterOf(filters)] },
      _count: { _all: true },
      _sum: { total: true, montantRegle: true, resteDu: true, remise: true },
    });
    return {
      nombre: result._count._all,
      total: result._sum.total ?? 0n,
      encaisse: result._sum.montantRegle ?? 0n,
      credit: result._sum.resteDu ?? 0n,
      remises: result._sum.remise ?? 0n,
    };
  }

  cancel(
    boutiqueId: string,
    saleId: string,
    input: CancelInput,
  ): Promise<CancelOutcome> {
    return this.prisma.$transaction(
      async (tx) => {
        // Verrou sur la vente : deux annulations simultanées ne remettent le stock qu'une fois.
        const locked = await tx.$queryRaw<{ statut: string }[]>`
          SELECT "statut"::text AS "statut" FROM "sales"
          WHERE "id" = ${saleId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
          FOR UPDATE`;
        const sale = locked[0];
        if (sale === undefined) {
          return 'notFound';
        }
        if (sale.statut === 'ANNULEE') {
          return 'alreadyCancelled';
        }
        await recordAudit(tx, {
          boutiqueId,
          userId: input.userId,
          deviceId: input.deviceId,
          action: 'sale.cancel',
          entityType: 'sale',
          entityId: saleId,
          avant: { statut: 'VALIDEE' },
          apres: { statut: 'ANNULEE', motif: input.motif },
        });
        await tx.sale.updateMany({
          where: { id: saleId, boutiqueId },
          data: {
            statut: 'ANNULEE',
            annuleeLe: input.now,
            annuleeParId: input.userId,
            motifAnnulation: input.motif,
          },
        });
        const items = await tx.saleItem.findMany({
          where: { saleId, sale: { boutiqueId } },
          orderBy: [{ productId: 'asc' }, { id: 'asc' }],
          select: { productId: true, quantite: true, coutUnitaire: true },
        });
        // Toujours dans le même ordre : jamais d'attente croisée avec une autre vente.
        for (const item of items) {
          await this.ledger.record(tx, {
            boutiqueId,
            productId: item.productId,
            type: 'ANNULATION_VENTE',
            quantite: Number(item.quantite.toString()),
            refType: 'sale',
            refId: saleId,
            userId: input.userId,
            occurredAt: input.now,
            coutUnitaire: item.coutUnitaire,
            ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
          });
        }
        return 'cancelled';
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }
}
