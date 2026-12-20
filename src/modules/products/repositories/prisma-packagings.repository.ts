import { Injectable } from '@nestjs/common';
import type { Prisma, ProductPackaging } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  IPackagingsRepository,
  PackagingPlan,
  PackagingRow,
} from './packagings-repository.interface';

function toRow(packaging: ProductPackaging): PackagingRow {
  return {
    id: packaging.id,
    nom: packaging.nom,
    quantiteBase: Number(packaging.quantiteBase.toString()),
    prixVente: packaging.prixVente,
    prixMin: packaging.prixMin,
    prixGros: packaging.prixGros,
    prixMinGros: packaging.prixMinGros,
    codeBarres: packaging.codeBarres,
    actif: packaging.actif,
  };
}

@Injectable()
export class PrismaPackagingsRepository implements IPackagingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(productId: string, boutiqueId: string): Promise<PackagingRow[]> {
    const rows = await this.prisma.productPackaging.findMany({
      where: { productId, boutiqueId },
      orderBy: [{ quantiteBase: 'asc' }, { nom: 'asc' }],
    });
    return rows.map(toRow);
  }

  apply(
    productId: string,
    boutiqueId: string,
    plan: PackagingPlan,
  ): Promise<PackagingRow[]> {
    return this.prisma.$transaction(async (tx) => {
      // Désactiver d'abord libère les codes-barres que la suite peut reprendre.
      if (plan.deactivate.length > 0) {
        await tx.productPackaging.updateMany({
          where: { id: { in: plan.deactivate }, productId, boutiqueId },
          data: { actif: false },
        });
      }
      for (const { id, data } of plan.update) {
        await tx.productPackaging.updateMany({
          where: { id, productId, boutiqueId },
          data: { ...data, actif: true },
        });
      }
      for (const data of plan.create) {
        const created: Prisma.ProductPackagingUncheckedCreateInput = {
          ...data,
          id: data.id ?? randomUUID(),
          boutiqueId,
          productId,
        };
        await tx.productPackaging.create({ data: created });
      }
      const rows = await tx.productPackaging.findMany({
        where: { productId, boutiqueId },
        orderBy: [{ quantiteBase: 'asc' }, { nom: 'asc' }],
      });
      return rows.map(toRow);
    });
  }
}
