import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CategoryRef, UnitRef } from '../import/import-rows';
import {
  ImportConflictError,
  type IImportRepository,
} from './import-repository.interface';
import type { NewProduct } from './products-repository.interface';

@Injectable()
export class PrismaImportRepository implements IImportRepository {
  constructor(private readonly prisma: PrismaService) {}

  listUnits(boutiqueId: string): Promise<UnitRef[]> {
    return this.prisma.unit.findMany({
      where: { boutiqueId },
      select: { id: true, code: true, nom: true, decimale: true, actif: true },
    });
  }

  listCategories(boutiqueId: string): Promise<CategoryRef[]> {
    return this.prisma.category.findMany({
      where: { boutiqueId },
      select: { id: true, nom: true, actif: true },
    });
  }

  async findUsedBarcodes(
    boutiqueId: string,
    codes: readonly string[],
  ): Promise<Map<string, string>> {
    const used = new Map<string, string>();
    if (codes.length === 0) return used;
    const wanted = [...codes];
    const [products, packagings] = await Promise.all([
      this.prisma.product.findMany({
        where: { boutiqueId, actif: true, codeBarres: { in: wanted } },
        select: { codeBarres: true, nom: true },
      }),
      this.prisma.productPackaging.findMany({
        where: {
          boutiqueId,
          actif: true,
          codeBarres: { in: wanted },
          product: { boutiqueId, actif: true },
        },
        select: { codeBarres: true, product: { select: { nom: true } } },
      }),
    ]);
    for (const { codeBarres, nom } of products) {
      if (codeBarres !== null) used.set(codeBarres, nom);
    }
    for (const { codeBarres, product } of packagings) {
      if (codeBarres !== null) used.set(codeBarres, product.nom);
    }
    return used;
  }

  async createMany(
    boutiqueId: string,
    userId: string,
    products: readonly NewProduct[],
  ): Promise<number> {
    if (products.length === 0) return 0;
    const rows = products.map((product) => ({ id: randomUUID(), product }));
    try {
      await this.prisma.$transaction([
        this.prisma.product.createMany({
          data: rows.map(({ id, product }) => ({
            id,
            boutiqueId,
            ...product,
            coutRevient: product.prixAchat,
          })),
        }),
        this.prisma.productPriceHistory.createMany({
          data: rows.map(({ id, product }) => ({
            productId: id,
            prixVente: product.prixVente,
            prixAchat: product.prixAchat,
            userId,
          })),
        }),
      ]);
    } catch (error) {
      // Index unique des codes-barres actifs : un autre produit a pris le code entre-temps.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ImportConflictError();
      }
      throw error;
    }
    return rows.length;
  }
}
