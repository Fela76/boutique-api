import { Injectable } from '@nestjs/common';
import { Prisma, type AnomalyType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  AnomalyFilters,
  AnomalyProduct,
  AnomalyRow,
  AnomalySale,
  IAnomaliesRepository,
} from './anomalies-repository.interface';

@Injectable()
export class PrismaAnomaliesRepository implements IAnomaliesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: AnomalyFilters,
    page: { skip: number; take: number },
  ): Promise<{ items: AnomalyRow[]; total: number }> {
    const extra: Prisma.AnomalyWhereInput = {
      ...(filters.resolu !== undefined ? { resolu: filters.resolu } : {}),
      ...(filters.type !== undefined
        ? { type: filters.type as AnomalyType }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.anomaly.findMany({
        where: { boutiqueId, AND: [extra] },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: page.skip,
        take: page.take,
      }),
      this.prisma.anomaly.count({ where: { boutiqueId, AND: [extra] } }),
    ]);
    return { items, total };
  }

  countOpen(boutiqueId: string): Promise<number> {
    return this.prisma.anomaly.count({ where: { boutiqueId, resolu: false } });
  }

  findById(id: string, boutiqueId: string): Promise<AnomalyRow | null> {
    return this.prisma.anomaly.findFirst({ where: { id, boutiqueId } });
  }

  async salesOf(boutiqueId: string, saleIds: string[]): Promise<AnomalySale[]> {
    if (saleIds.length === 0) {
      return [];
    }
    const sales = await this.prisma.sale.findMany({
      where: { boutiqueId, id: { in: saleIds } },
      include: { customer: { select: { nom: true } } },
    });
    const sellers = await this.prisma.user.findMany({
      where: {
        boutiqueId,
        id: { in: [...new Set(sales.map((s) => s.userId))] },
      },
      select: { id: true, nom: true },
    });
    const names = new Map(sellers.map((u) => [u.id, u.nom]));
    return sales.map((sale) => ({
      id: sale.id,
      numero: sale.numero,
      statut: sale.statut,
      total: sale.total,
      vendeur: names.get(sale.userId) ?? '—',
      client: sale.customer?.nom ?? null,
      occurredAt: sale.occurredAt,
    }));
  }

  async productsOf(
    boutiqueId: string,
    saleIds: string[],
  ): Promise<Map<string, AnomalyProduct[]>> {
    const result = new Map<string, AnomalyProduct[]>();
    if (saleIds.length === 0) {
      return result;
    }
    const items = await this.prisma.saleItem.findMany({
      where: { saleId: { in: saleIds }, sale: { boutiqueId } },
      select: { saleId: true, productId: true, nomProduit: true },
    });
    const stocks = await this.prisma.productStock.findMany({
      where: {
        boutiqueId,
        productId: { in: [...new Set(items.map((i) => i.productId))] },
      },
      select: { productId: true, quantite: true },
    });
    const stockOf = new Map(
      stocks.map((s) => [s.productId, Number(s.quantite.toString())]),
    );
    for (const item of items) {
      const list = result.get(item.saleId) ?? [];
      if (!list.some((p) => p.productId === item.productId)) {
        list.push({
          productId: item.productId,
          nom: item.nomProduit,
          stock: stockOf.get(item.productId) ?? 0,
        });
      }
      result.set(item.saleId, list);
    }
    return result;
  }

  async resolve(
    id: string,
    boutiqueId: string,
    userId: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.anomaly.updateMany({
      where: { id, boutiqueId, resolu: false },
      data: { resolu: true, resoluParId: userId, resoluLe: now },
    });
    return count > 0;
  }
}
