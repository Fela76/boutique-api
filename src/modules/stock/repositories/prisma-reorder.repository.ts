import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  IReorderRepository,
  ReorderFilters,
  ReorderRow,
} from './reorder-repository.interface';

const INCLUDE = {
  unit: { select: { id: true, nom: true, decimale: true } },
  supplier: { select: { id: true, nom: true } },
  category: { select: { id: true, nom: true } },
  stock: { select: { quantite: true } },
  packagings: {
    where: { actif: true },
    orderBy: { quantiteBase: 'desc' },
    take: 1,
    select: { id: true, nom: true, quantiteBase: true },
  },
} satisfies Prisma.ProductInclude;

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

@Injectable()
export class PrismaReorderRepository implements IReorderRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: ReorderFilters,
  ): Promise<ReorderRow[]> {
    const ids = await this.idsAtOrBelowThreshold(boutiqueId);
    const search = filters.search?.trim();
    const where: Prisma.ProductWhereInput = {
      boutiqueId,
      actif: true,
      id: { in: ids },
      ...(filters.supplierId !== undefined
        ? { supplierId: filters.supplierId }
        : filters.withoutSupplier === true
          ? { supplierId: null }
          : {}),
      ...(search !== undefined && search !== ''
        ? {
            OR: [
              { nom: { contains: search, mode: 'insensitive' } },
              {
                supplier: { nom: { contains: search, mode: 'insensitive' } },
              },
            ],
          }
        : {}),
    };
    // eslint-disable-next-line boutique/require-boutique-id-filter -- `where` construit plus haut, il contient boutiqueId
    const products = await this.prisma.product.findMany({
      where,
      include: INCLUDE,
    });
    return products.map((product) => {
      const [packaging] = product.packagings;
      return {
        productId: product.id,
        nom: product.nom,
        unit: product.unit,
        supplier: product.supplier,
        imageUrl: product.imageUrl,
        category: product.category,
        quantite: product.stock === null ? 0 : toNumber(product.stock.quantite),
        seuilAlerte: toNumber(product.seuilAlerte),
        coutRevient: product.coutRevient,
        packaging:
          packaging === undefined
            ? null
            : {
                id: packaging.id,
                nom: packaging.nom,
                quantiteBase: toNumber(packaging.quantiteBase),
              },
      };
    });
  }

  /** Même règle que « Faible », « Épuisé » et « Négatif » réunis : stock ≤ seuil. */
  private async idsAtOrBelowThreshold(boutiqueId: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT p."id"
      FROM "products" p
      LEFT JOIN "product_stock" s ON s."product_id" = p."id"
      WHERE p."boutique_id" = ${boutiqueId}::uuid
        AND p."actif" = true
        AND COALESCE(s."quantite", 0) <= p."seuil_alerte"
    `);
    return rows.map((row) => row.id);
  }
}
