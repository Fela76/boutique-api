import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import type {
  CancelExpenseOutcome,
  ExpenseCategoryRow,
  ExpenseChanges,
  ExpenseFilters,
  ExpenseRow,
  ExpenseTotals,
  IExpensesRepository,
  NewExpense,
  UpdateOutcome,
} from './expenses-repository.interface';

/** `2026-12-02` → une date (minuit UTC) : la colonne est de type DATE. */
const asDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
const asDay = (date: Date): string => date.toISOString().slice(0, 10);

/** Les filtres de la liste, sans la boutique : elle est toujours écrite en littéral dans chaque requête. */
function filterOf(filters: ExpenseFilters): Prisma.ExpenseWhereInput {
  const search = filters.search?.trim();
  return {
    ...(filters.categoryId !== undefined
      ? { categoryId: filters.categoryId }
      : {}),
    ...(filters.from !== undefined || filters.to !== undefined
      ? {
          date: {
            ...(filters.from !== undefined
              ? { gte: asDate(filters.from) }
              : {}),
            ...(filters.to !== undefined ? { lte: asDate(filters.to) } : {}),
          },
        }
      : {}),
    ...(filters.statut === 'ACTIVE' ? { annuleeLe: null } : {}),
    ...(filters.statut === 'ANNULEE' ? { annuleeLe: { not: null } } : {}),
    ...(search !== undefined && search !== ''
      ? {
          OR: [
            { description: { contains: search, mode: 'insensitive' as const } },
            {
              category: {
                is: { nom: { contains: search, mode: 'insensitive' as const } },
              },
            },
          ],
        }
      : {}),
  };
}

type Loaded = Prisma.ExpenseGetPayload<{
  include: { category: { select: { nom: true } } };
}>;

@Injectable()
export class PrismaExpensesRepository implements IExpensesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listCategories(boutiqueId: string): Promise<ExpenseCategoryRow[]> {
    const rows = await this.prisma.expenseCategory.findMany({
      where: { boutiqueId },
      orderBy: { nom: 'asc' },
      include: { _count: { select: { expenses: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      nom: r.nom,
      actif: r.actif,
      depenses: r._count.expenses,
    }));
  }

  async createCategory(
    boutiqueId: string,
    nom: string,
  ): Promise<ExpenseCategoryRow> {
    const row = await this.prisma.expenseCategory.create({
      data: { id: crypto.randomUUID(), boutiqueId, nom },
    });
    return { id: row.id, nom: row.nom, actif: row.actif, depenses: 0 };
  }

  async updateCategory(
    id: string,
    boutiqueId: string,
    changes: { nom?: string; actif?: boolean },
  ): Promise<ExpenseCategoryRow | null> {
    const { count } = await this.prisma.expenseCategory.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    if (count !== 1) {
      return null;
    }
    const row = await this.prisma.expenseCategory.findFirst({
      where: { id, boutiqueId },
      include: { _count: { select: { expenses: true } } },
    });
    return row === null
      ? null
      : {
          id: row.id,
          nom: row.nom,
          actif: row.actif,
          depenses: row._count.expenses,
        };
  }

  findCategory(id: string, boutiqueId: string) {
    return this.prisma.expenseCategory.findFirst({
      where: { id, boutiqueId },
      select: { id: true, actif: true },
    });
  }

  async list(
    boutiqueId: string,
    filters: ExpenseFilters,
    page: { skip: number; take: number },
    sort: { by: 'date' | 'montant'; order: 'asc' | 'desc' },
  ): Promise<{ items: ExpenseRow[]; total: number }> {
    const filter = filterOf(filters);
    const [rows, total] = await Promise.all([
      this.prisma.expense.findMany({
        where: { boutiqueId, AND: [filter] },
        orderBy: [
          sort.by === 'montant'
            ? { montant: sort.order }
            : { date: sort.order },
          { occurredAt: sort.order },
          { id: 'asc' },
        ],
        skip: page.skip,
        take: page.take,
        include: { category: { select: { nom: true } } },
      }),
      this.prisma.expense.count({ where: { boutiqueId, AND: [filter] } }),
    ]);
    return { items: await this.toRows(boutiqueId, rows), total };
  }

  async summary(
    boutiqueId: string,
    filters: ExpenseFilters,
  ): Promise<ExpenseTotals> {
    const groups = await this.prisma.expense.groupBy({
      by: ['categoryId'],
      where: {
        boutiqueId,
        annuleeLe: null,
        AND: [filterOf({ ...filters, statut: 'ACTIVE' })],
      },
      _sum: { montant: true },
      _count: { _all: true },
    });
    const names = await this.prisma.expenseCategory.findMany({
      where: { boutiqueId, id: { in: groups.map((g) => g.categoryId) } },
      select: { id: true, nom: true },
    });
    const nameOf = new Map(names.map((c) => [c.id, c.nom]));
    const parCategorie = groups
      .map((g) => ({
        categoryId: g.categoryId,
        categorie: nameOf.get(g.categoryId) ?? '—',
        total: g._sum.montant ?? 0n,
        nombre: g._count._all,
      }))
      .sort((a, b) => (a.total === b.total ? 0 : a.total > b.total ? -1 : 1));
    return {
      total: parCategorie.reduce((sum, g) => sum + g.total, 0n),
      nombre: parCategorie.reduce((sum, g) => sum + g.nombre, 0),
      parCategorie,
    };
  }

  async findById(id: string, boutiqueId: string): Promise<ExpenseRow | null> {
    const row = await this.prisma.expense.findFirst({
      where: { id, boutiqueId },
      include: { category: { select: { nom: true } } },
    });
    return row === null
      ? null
      : ((await this.toRows(boutiqueId, [row]))[0] ?? null);
  }

  async create(boutiqueId: string, input: NewExpense): Promise<ExpenseRow> {
    const known = await this.findById(input.id, boutiqueId);
    if (known !== null) {
      return known;
    }
    try {
      await this.prisma.expense.create({
        data: {
          id: input.id,
          boutiqueId,
          categoryId: input.categoryId,
          montant: input.montant,
          moyen: input.moyen,
          date: asDate(input.date),
          description: input.description,
          userId: input.userId,
          deviceId: input.deviceId,
          occurredAt: input.occurredAt,
        },
      });
    } catch (error) {
      // Deux envois simultanés de la même dépense : l'un gagne, l'autre relit.
      const replay =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002';
      if (!replay) {
        throw error;
      }
    }
    const created = await this.findById(input.id, boutiqueId);
    if (created === null) {
      throw new Error('Dépense créée mais introuvable.');
    }
    return created;
  }

  async update(
    id: string,
    boutiqueId: string,
    changes: ExpenseChanges,
  ): Promise<UpdateOutcome> {
    const existing = await this.findById(id, boutiqueId);
    if (existing === null) {
      return { kind: 'notFound' };
    }
    if (existing.annulation !== null) {
      return { kind: 'cancelled' };
    }
    const { count } = await this.prisma.expense.updateMany({
      where: { id, boutiqueId, annuleeLe: null },
      data: {
        ...(changes.categoryId !== undefined
          ? { categoryId: changes.categoryId }
          : {}),
        ...(changes.montant !== undefined ? { montant: changes.montant } : {}),
        ...(changes.moyen !== undefined ? { moyen: changes.moyen } : {}),
        ...(changes.date !== undefined ? { date: asDate(changes.date) } : {}),
        ...(changes.description !== undefined
          ? { description: changes.description }
          : {}),
      },
    });
    if (count === 0) {
      return { kind: 'cancelled' };
    }
    const row = await this.findById(id, boutiqueId);
    return row === null ? { kind: 'notFound' } : { kind: 'updated', row };
  }

  async cancel(
    id: string,
    boutiqueId: string,
    input: { motif: string; userId: string; now: Date },
  ): Promise<CancelExpenseOutcome> {
    // Une seule requête conditionnelle : deux annulations simultanées, une seule passe.
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.expense.updateMany({
        where: { id, boutiqueId, annuleeLe: null },
        data: {
          annuleeLe: input.now,
          annuleeParId: input.userId,
          motifAnnulation: input.motif,
        },
      });
      if (count === 1) {
        await recordAudit(tx, {
          boutiqueId,
          userId: input.userId,
          action: 'expense.cancel',
          entityType: 'expense',
          entityId: id,
          apres: { motif: input.motif },
        });
      }
      return count === 1;
    });
    if (cancelled) {
      return 'cancelled';
    }
    const exists = await this.prisma.expense.count({
      where: { id, boutiqueId },
    });
    return exists === 0 ? 'notFound' : 'alreadyCancelled';
  }

  private async toRows(
    boutiqueId: string,
    rows: Loaded[],
  ): Promise<ExpenseRow[]> {
    const ids = [
      ...new Set(
        rows.flatMap((r) => [
          r.userId,
          ...(r.annuleeParId !== null ? [r.annuleeParId] : []),
        ]),
      ),
    ];
    const users = await this.prisma.user.findMany({
      where: { boutiqueId, id: { in: ids } },
      select: { id: true, nom: true },
    });
    const names = new Map(users.map((u) => [u.id, u.nom]));
    return rows.map((r) => ({
      id: r.id,
      categoryId: r.categoryId,
      categorie: r.category.nom,
      montant: r.montant,
      moyen: r.moyen,
      date: asDay(r.date),
      description: r.description,
      creePar: names.get(r.userId) ?? '—',
      annulation:
        r.annuleeLe === null
          ? null
          : {
              le: r.annuleeLe,
              motif: r.motifAnnulation ?? '',
              par: names.get(r.annuleeParId ?? '') ?? '—',
            },
      createdAt: r.createdAt,
    }));
  }
}
