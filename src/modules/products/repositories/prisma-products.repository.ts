import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import { internalEan13 } from '../ean13';
import type { StockState } from '../../stock/stock-rules';
import { stockStateCondition } from '../../stock/stock-state-sql';
import type {
  CatalogRow,
  IProductsRepository,
  NewProduct,
  ProductChanges,
  ProductListFilters,
  ProductRow,
  ScannedPackaging,
} from './products-repository.interface';

const INCLUDE = {
  unit: { select: { id: true, nom: true, decimale: true } },
  category: { select: { id: true, nom: true } },
  stock: { select: { quantite: true } },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof INCLUDE;
}>;

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

const toAmount = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

function toRow(product: ProductWithRelations): ProductRow {
  return {
    id: product.id,
    nom: product.nom,
    unit: product.unit,
    category: product.category,
    supplierId: product.supplierId,
    prixVente: product.prixVente,
    prixMin: product.prixMin,
    prixGros: product.prixGros,
    prixMinGros: product.prixMinGros,
    prixAchat: product.prixAchat,
    coutRevient: product.coutRevient,
    seuilAlerte: toNumber(product.seuilAlerte),
    datePeremption: product.datePeremption,
    codeBarres: product.codeBarres,
    codeInterne: product.codeInterne,
    imageUrl: product.imageUrl,
    actif: product.actif,
    stock: product.stock === null ? 0 : toNumber(product.stock.quantite),
    createdAt: product.createdAt,
  };
}

@Injectable()
export class PrismaProductsRepository implements IProductsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: ProductListFilters,
  ): Promise<{ items: ProductRow[]; total: number }> {
    const ids =
      filters.stockState === undefined
        ? undefined
        : await this.idsByStockState(boutiqueId, filters.stockState);
    const search = filters.search?.trim();
    const where: Prisma.ProductWhereInput = {
      boutiqueId,
      ...(ids !== undefined ? { id: { in: ids } } : {}),
      ...(filters.actif !== undefined ? { actif: filters.actif } : {}),
      ...(filters.categoryId !== undefined
        ? { categoryId: filters.categoryId }
        : {}),
      ...(filters.supplierId !== undefined
        ? { supplierId: filters.supplierId }
        : filters.withoutSupplier === true
          ? { supplierId: null }
          : {}),
      ...(search !== undefined && search !== ''
        ? {
            OR: [
              { nom: { contains: search, mode: 'insensitive' } },
              { codeBarres: { contains: search } },
              {
                packagings: {
                  some: { boutiqueId, codeBarres: { contains: search } },
                },
              },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      // eslint-disable-next-line boutique/require-boutique-id-filter -- `where` construit plus haut, il contient boutiqueId
      this.prisma.product.findMany({
        where,
        include: INCLUDE,
        // À date égale (import d'un fichier), l'ordre alphabétique.
        orderBy: [
          { [filters.sortBy]: filters.sortOrder },
          { nom: 'asc' },
          { id: 'asc' },
        ],
        skip: filters.skip,
        take: filters.take,
      }),
      // eslint-disable-next-line boutique/require-boutique-id-filter -- même `where`, avec boutiqueId
      this.prisma.product.count({ where }),
    ]);
    return { items: items.map(toRow), total };
  }

  async listCatalog(
    boutiqueId: string,
    page: { skip: number; take: number },
  ): Promise<{ items: CatalogRow[]; total: number }> {
    const where: Prisma.ProductWhereInput = { boutiqueId, actif: true };
    const [products, total] = await this.prisma.$transaction([
      // eslint-disable-next-line boutique/require-boutique-id-filter -- `where` construit plus haut, il contient boutiqueId
      this.prisma.product.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: page.skip,
        take: page.take,
        include: {
          stock: { select: { quantite: true } },
          packagings: {
            where: { actif: true },
            orderBy: { quantiteBase: 'asc' },
          },
        },
      }),
      // eslint-disable-next-line boutique/require-boutique-id-filter -- même `where`, avec boutiqueId
      this.prisma.product.count({ where }),
    ]);
    return {
      items: products.map((product) => ({
        id: product.id,
        nom: product.nom,
        unitId: product.unitId,
        categoryId: product.categoryId,
        supplierId: product.supplierId,
        prixVente: product.prixVente,
        prixMin: product.prixMin,
        prixGros: product.prixGros,
        prixMinGros: product.prixMinGros,
        prixAchat: product.prixAchat,
        coutRevient: product.coutRevient,
        seuilAlerte: toNumber(product.seuilAlerte),
        codeBarres: product.codeBarres,
        imageUrl: product.imageUrl,
        createdAt: product.createdAt,
        stock: product.stock === null ? 0 : toNumber(product.stock.quantite),
        packagings: product.packagings.map((packaging) => ({
          id: packaging.id,
          nom: packaging.nom,
          quantiteBase: toNumber(packaging.quantiteBase),
          prixVente: packaging.prixVente,
          prixMin: packaging.prixMin,
          prixGros: packaging.prixGros,
          prixMinGros: packaging.prixMinGros,
          codeBarres: packaging.codeBarres,
        })),
      })),
      total,
    };
  }

  async findById(id: string, boutiqueId: string): Promise<ProductRow | null> {
    const product = await this.prisma.product.findFirst({
      where: { id, boutiqueId },
      include: INCLUDE,
    });
    return product === null ? null : toRow(product);
  }

  async findActiveByBarcode(
    boutiqueId: string,
    code: string,
  ): Promise<{
    product: ProductRow;
    packaging: ScannedPackaging | null;
  } | null> {
    const direct = await this.prisma.product.findFirst({
      where: { boutiqueId, actif: true, codeBarres: code },
      include: INCLUDE,
    });
    if (direct !== null) {
      return { product: toRow(direct), packaging: null };
    }
    const packaging = await this.prisma.productPackaging.findFirst({
      where: {
        boutiqueId,
        actif: true,
        codeBarres: code,
        product: { boutiqueId, actif: true },
      },
      include: { product: { include: INCLUDE } },
    });
    if (packaging === null) {
      return null;
    }
    return {
      product: toRow(packaging.product),
      packaging: {
        id: packaging.id,
        nom: packaging.nom,
        quantiteBase: toNumber(packaging.quantiteBase),
        prixVente: packaging.prixVente,
        prixMin: packaging.prixMin,
        prixGros: packaging.prixGros,
        prixMinGros: packaging.prixMinGros,
      },
    };
  }

  async findBarcodeOwner(
    boutiqueId: string,
    code: string,
    excludeProductId?: string,
  ): Promise<{ productId: string; nom: string } | null> {
    const notExcluded =
      excludeProductId === undefined ? {} : { id: { not: excludeProductId } };
    const product = await this.prisma.product.findFirst({
      where: { boutiqueId, actif: true, codeBarres: code, ...notExcluded },
      select: { id: true, nom: true },
    });
    if (product !== null) {
      return { productId: product.id, nom: product.nom };
    }
    const packaging = await this.prisma.productPackaging.findFirst({
      where: {
        boutiqueId,
        actif: true,
        codeBarres: code,
        product: { boutiqueId, actif: true, ...notExcluded },
      },
      select: { product: { select: { id: true, nom: true } } },
    });
    return packaging === null
      ? null
      : { productId: packaging.product.id, nom: packaging.product.nom };
  }

  findUnit(id: string, boutiqueId: string) {
    return this.prisma.unit.findFirst({
      where: { id, boutiqueId },
      select: { id: true, nom: true, decimale: true, actif: true },
    });
  }

  findCategory(id: string, boutiqueId: string) {
    return this.prisma.category.findFirst({
      where: { id, boutiqueId },
      select: { id: true, actif: true },
    });
  }

  findSupplier(id: string, boutiqueId: string) {
    return this.prisma.supplier.findFirst({
      where: { id, boutiqueId },
      select: { id: true, actif: true },
    });
  }

  create(
    boutiqueId: string,
    userId: string,
    data: NewProduct,
  ): Promise<ProductRow> {
    return this.prisma.$transaction(async (tx) => {
      const id = data.id ?? randomUUID();
      // Tant que rien n'a été reçu, le prix d'achat saisi sert de coût (bénéfice et valeur du stock).
      await tx.product.create({
        data: { id, boutiqueId, ...data, coutRevient: data.prixAchat },
      });
      await tx.productPriceHistory.create({
        data: {
          productId: id,
          prixVente: data.prixVente,
          prixAchat: data.prixAchat,
          userId,
        },
      });
      await recordAudit(tx, {
        boutiqueId,
        userId,
        action: 'product.create',
        entityType: 'product',
        entityId: id,
        apres: {
          nom: data.nom,
          prixVente: data.prixVente === null ? null : Number(data.prixVente),
          prixMin: data.prixMin === null ? null : Number(data.prixMin),
          prixGros: data.prixGros === null ? null : Number(data.prixGros),
          prixMinGros:
            data.prixMinGros === null ? null : Number(data.prixMinGros),
          prixAchat: Number(data.prixAchat),
        },
      });
      const created = await tx.product.findFirstOrThrow({
        where: { id, boutiqueId },
        include: INCLUDE,
      });
      return toRow(created);
    });
  }

  update(
    id: string,
    boutiqueId: string,
    userId: string,
    changes: ProductChanges,
    recordPrice: boolean,
  ): Promise<ProductRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const before = recordPrice
        ? await tx.product.findFirst({
            where: { id, boutiqueId },
            select: {
              prixVente: true,
              prixMin: true,
              prixGros: true,
              prixMinGros: true,
              prixAchat: true,
            },
          })
        : null;
      const { count } = await tx.product.updateMany({
        where: { id, boutiqueId },
        data: { ...changes, version: { increment: 1 } },
      });
      if (count !== 1) {
        return null;
      }
      if (changes.prixAchat !== undefined) {
        const received = await tx.purchaseReceptionItem.findFirst({
          where: { productId: id, reception: { boutiqueId } },
          select: { id: true },
        });
        // Après une réception, le coût réel prime : le prix saisi ne le remplace plus.
        if (received === null) {
          await tx.product.updateMany({
            where: { id, boutiqueId },
            data: { coutRevient: changes.prixAchat },
          });
        }
      }
      const updated = await tx.product.findFirstOrThrow({
        where: { id, boutiqueId },
        include: INCLUDE,
      });
      if (recordPrice) {
        await tx.productPriceHistory.create({
          data: {
            productId: id,
            prixVente: updated.prixVente,
            prixAchat: updated.prixAchat,
            userId,
          },
        });
        // Un changement de prix est toujours tracé : avant, après, par qui (D-04).
        await recordAudit(tx, {
          boutiqueId,
          userId,
          action: 'product.price',
          entityType: 'product',
          entityId: id,
          avant: {
            prixVente: toAmount(before?.prixVente ?? null),
            prixMin: toAmount(before?.prixMin ?? null),
            prixGros: toAmount(before?.prixGros ?? null),
            prixMinGros: toAmount(before?.prixMinGros ?? null),
            prixAchat: Number(before?.prixAchat ?? 0n),
          },
          apres: {
            prixVente: toAmount(updated.prixVente),
            prixMin: toAmount(updated.prixMin),
            prixGros: toAmount(updated.prixGros),
            prixMinGros: toAmount(updated.prixMinGros),
            prixAchat: Number(updated.prixAchat),
          },
        });
      }
      return toRow(updated);
    });
  }

  assignInternalCode(
    id: string,
    boutiqueId: string,
  ): Promise<ProductRow | null> {
    return this.prisma.$transaction(async (tx) => {
      // Un verrou par boutique : le calcul du prochain numéro et l'écriture sont indivisibles.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${boutiqueId}))`;
      // Le plus grand numéro déjà pris, produits et conditionnements, même désactivés :
      // un code interne n'est jamais réattribué.
      const rows = await tx.$queryRaw<{ max: number | null }[]>`
        SELECT max(sequence)::int AS max FROM (
          SELECT substring("code_barres" from 4 for 9)::bigint AS sequence
          FROM "products"
          WHERE "boutique_id" = ${boutiqueId}::uuid AND "code_barres" ~ '^200[0-9]{10}$'
          UNION ALL
          SELECT substring("code_barres" from 4 for 9)::bigint
          FROM "product_packagings"
          WHERE "boutique_id" = ${boutiqueId}::uuid AND "code_barres" ~ '^200[0-9]{10}$'
        ) taken
      `;
      const code = internalEan13((rows[0]?.max ?? 0) + 1, 0);
      const { count } = await tx.product.updateMany({
        where: { id, boutiqueId },
        data: {
          codeBarres: code,
          codeInterne: true,
          version: { increment: 1 },
        },
      });
      if (count !== 1) {
        return null;
      }
      const updated = await tx.product.findFirstOrThrow({
        where: { id, boutiqueId },
        include: INCLUDE,
      });
      return toRow(updated);
    });
  }

  private async idsByStockState(
    boutiqueId: string,
    state: StockState,
  ): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT p."id"
      FROM "products" p
      LEFT JOIN "product_stock" s ON s."product_id" = p."id"
      WHERE p."boutique_id" = ${boutiqueId}::uuid AND ${stockStateCondition(state)}
    `);
    return rows.map((row) => row.id);
  }
}
