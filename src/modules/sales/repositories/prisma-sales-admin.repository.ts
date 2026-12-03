import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { StockLedger } from '../../stock/stock-ledger';
import type {
  CancelInput,
  CancelOutcome,
  ISalesAdminRepository,
  SaleListFilters,
  SaleListRow,
  SalesTotals,
} from './sales-admin-repository.interface';

/** Les filtres de la liste, sans la boutique : elle est toujours écrite en littéral dans chaque requête. */
function filterOf(filters: SaleListFilters): Prisma.SaleWhereInput {
  const search = filters.search?.trim();
  const contains = (value: string) => ({
    contains: value,
    mode: 'insensitive' as const,
  });
  return {
    ...(filters.userId !== undefined ? { userId: filters.userId } : {}),
    ...(filters.statut !== undefined ? { statut: filters.statut } : {}),
    ...(filters.from !== undefined || filters.to !== undefined
      ? {
          occurredAt: {
            ...(filters.from !== undefined ? { gte: filters.from } : {}),
            ...(filters.to !== undefined ? { lte: filters.to } : {}),
          },
        }
      : {}),
    ...(filters.productId !== undefined
      ? { items: { some: { productId: filters.productId } } }
      : {}),
    ...(search !== undefined && search !== ''
      ? {
          OR: [
            { numero: contains(search) },
            { customer: { is: { nom: contains(search) } } },
            { items: { some: { nomProduit: contains(search) } } },
          ],
        }
      : {}),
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
  ): Promise<{ items: SaleListRow[]; total: number }> {
    const filter = filterOf(filters);
    const [sales, total] = await Promise.all([
      this.prisma.sale.findMany({
        where: { boutiqueId, AND: [filter] },
        orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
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
        articles: sale._count.items,
        total: sale.total,
        montantRegle: sale.montantRegle,
        resteDu: sale.resteDu,
      })),
      total,
    };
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
