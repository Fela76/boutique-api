import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { stockStateCondition } from '../stock-state-sql';
import type { StockState } from '../stock-rules';
import type {
  IStockRepository,
  StockListFilters,
  StockRow,
  StockSummaryRow,
} from './stock-repository.interface';

const INCLUDE = {
  unit: { select: { id: true, nom: true, decimale: true } },
  category: { select: { id: true, nom: true } },
  stock: { select: { quantite: true } },
  packagings: {
    where: { actif: true },
    orderBy: { quantiteBase: 'asc' },
    select: { id: true, nom: true, quantiteBase: true },
  },
} satisfies Prisma.ProductInclude;

type ProductWithStock = Prisma.ProductGetPayload<{ include: typeof INCLUDE }>;

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

function toRow(product: ProductWithStock): StockRow {
  return {
    productId: product.id,
    nom: product.nom,
    imageUrl: product.imageUrl,
    unit: product.unit,
    category: product.category,
    supplierId: product.supplierId,
    quantite: product.stock === null ? 0 : toNumber(product.stock.quantite),
    seuilAlerte: toNumber(product.seuilAlerte),
    coutRevient: product.coutRevient,
    datePeremption: product.datePeremption,
    packagings: product.packagings.map((packaging) => ({
      id: packaging.id,
      nom: packaging.nom,
      quantiteBase: toNumber(packaging.quantiteBase),
    })),
  };
}

interface SummaryDbRow {
  category_id: string | null;
  category_nom: string | null;
  produits: number;
  valeur: string;
  normal: number;
  faible: number;
  epuise: number;
  negatif: number;
  bientot_perimes: number;
}

@Injectable()
export class PrismaStockRepository implements IStockRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: StockListFilters,
  ): Promise<{ items: StockRow[]; total: number }> {
    const ids =
      filters.state === undefined
        ? undefined
        : await this.idsByState(boutiqueId, filters.state);
    const search = filters.search?.trim();
    const where: Prisma.ProductWhereInput = {
      boutiqueId,
      actif: true,
      ...(ids !== undefined ? { id: { in: ids } } : {}),
      ...(filters.categoryId !== undefined
        ? { categoryId: filters.categoryId }
        : {}),
      ...(filters.supplierId !== undefined
        ? { supplierId: filters.supplierId }
        : filters.withoutSupplier === true
          ? { supplierId: null }
          : {}),
      ...(filters.expiresBefore !== undefined
        ? {
            datePeremption: { lte: filters.expiresBefore },
            stock: { is: { quantite: { gt: 0 } } },
          }
        : {}),
      ...(search !== undefined && search !== ''
        ? {
            OR: [
              { nom: { contains: search, mode: 'insensitive' } },
              { codeBarres: { contains: search } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      filters.sortBy === 'stock'
        ? [{ stock: { quantite: filters.sortOrder } }, { id: 'asc' }]
        : filters.sortBy === 'createdAt'
          ? [{ createdAt: filters.sortOrder }, { id: 'asc' }]
          : [{ nom: filters.sortOrder }, { id: 'asc' }];
    const [items, total] = await this.prisma.$transaction([
      // eslint-disable-next-line boutique/require-boutique-id-filter -- `where` construit plus haut, il contient boutiqueId
      this.prisma.product.findMany({
        where,
        include: INCLUDE,
        orderBy,
        skip: filters.skip,
        take: filters.take,
      }),
      // eslint-disable-next-line boutique/require-boutique-id-filter -- même `where`, avec boutiqueId
      this.prisma.product.count({ where }),
    ]);
    return { items: items.map(toRow), total };
  }

  async summary(
    boutiqueId: string,
    expiresBefore: Date,
  ): Promise<StockSummaryRow[]> {
    const quantite = Prisma.sql`COALESCE(s."quantite", 0)`;
    const rows = await this.prisma.$queryRaw<SummaryDbRow[]>(Prisma.sql`
      SELECT
        c."id" AS category_id,
        c."nom" AS category_nom,
        COUNT(*)::int AS produits,
        COALESCE(SUM(ROUND(GREATEST(${quantite}, 0) * p."cout_revient")), 0)::text AS valeur,
        (COUNT(*) FILTER (WHERE ${stockStateCondition('NORMAL')}))::int AS normal,
        (COUNT(*) FILTER (WHERE ${stockStateCondition('FAIBLE')}))::int AS faible,
        (COUNT(*) FILTER (WHERE ${stockStateCondition('EPUISE')}))::int AS epuise,
        (COUNT(*) FILTER (WHERE ${stockStateCondition('NEGATIF')}))::int AS negatif,
        (COUNT(*) FILTER (
          WHERE ${quantite} > 0
            AND p."date_peremption" IS NOT NULL
            AND p."date_peremption" <= ${expiresBefore}::date
        ))::int AS bientot_perimes
      FROM "products" p
      LEFT JOIN "product_stock" s ON s."product_id" = p."id"
      LEFT JOIN "categories" c ON c."id" = p."category_id"
      WHERE p."boutique_id" = ${boutiqueId}::uuid AND p."actif" = true
      GROUP BY c."id", c."nom"
      ORDER BY SUM(ROUND(GREATEST(${quantite}, 0) * p."cout_revient")) DESC, c."nom" ASC NULLS LAST
    `);
    return rows.map((row) => ({
      categoryId: row.category_id,
      categoryNom: row.category_nom,
      produits: row.produits,
      valeur: BigInt(row.valeur),
      normal: row.normal,
      faible: row.faible,
      epuise: row.epuise,
      negatif: row.negatif,
      bientotPerimes: row.bientot_perimes,
    }));
  }

  private async idsByState(
    boutiqueId: string,
    state: StockState,
  ): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT p."id"
      FROM "products" p
      LEFT JOIN "product_stock" s ON s."product_id" = p."id"
      WHERE p."boutique_id" = ${boutiqueId}::uuid
        AND p."actif" = true
        AND ${stockStateCondition(state)}
    `);
    return rows.map((row) => row.id);
  }
}
