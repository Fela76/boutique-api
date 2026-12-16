import { Injectable } from '@nestjs/common';
import type { Category } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  CategoryChanges,
  CategoryRow,
  ICategoriesRepository,
} from './categories-repository.interface';

type CategoryWithCount = Category & { _count: { products: number } };

const WITH_COUNT = { _count: { select: { products: true } } } as const;

function toRow(category: CategoryWithCount): CategoryRow {
  return {
    id: category.id,
    nom: category.nom,
    actif: category.actif,
    produits: category._count.products,
  };
}

@Injectable()
export class PrismaCategoriesRepository implements ICategoriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(boutiqueId: string): Promise<CategoryRow[]> {
    const categories = await this.prisma.category.findMany({
      where: { boutiqueId },
      orderBy: { nom: 'asc' },
      include: WITH_COUNT,
    });
    return categories.map(toRow);
  }

  async create(
    boutiqueId: string,
    nom: string,
    id: string = randomUUID(),
  ): Promise<CategoryRow> {
    const category = await this.prisma.category.create({
      data: { id, boutiqueId, nom },
      include: WITH_COUNT,
    });
    return toRow(category);
  }

  async update(
    id: string,
    boutiqueId: string,
    changes: CategoryChanges,
  ): Promise<CategoryRow | null> {
    const { count } = await this.prisma.category.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    if (count !== 1) {
      return null;
    }
    const category = await this.prisma.category.findFirst({
      where: { id, boutiqueId },
      include: WITH_COUNT,
    });
    return category === null ? null : toRow(category);
  }
}
