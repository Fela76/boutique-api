import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import { normalizeName } from '../../common/text/normalize-name';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CancelExpenseDto,
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ExpenseCategoryDto,
  ExpenseDto,
  ExpensesSummaryDto,
  ListExpensesQueryDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
} from './dto/expense.dto';
import {
  EXPENSES_REPOSITORY,
  type ExpenseChanges,
  type ExpenseFilters,
  type ExpenseRow,
  type IExpensesRepository,
} from './repositories/expenses-repository.interface';

function toDto(row: ExpenseRow): ExpenseDto {
  return {
    id: row.id,
    categoryId: row.categoryId,
    categorie: row.categorie,
    montant: Number(row.montant),
    moyen: row.moyen,
    date: row.date,
    description: row.description,
    creePar: row.creePar,
    annulation:
      row.annulation === null
        ? null
        : {
            le: row.annulation.le.toISOString(),
            motif: row.annulation.motif,
            par: row.annulation.par,
          },
    createdAt: row.createdAt.toISOString(),
  };
}

const clean = (text: string | null | undefined): string | null => {
  const value = text?.trim();
  return value === undefined || value === '' ? null : value;
};

function filtersOf(query: ListExpensesQueryDto): ExpenseFilters {
  return {
    ...(query.from !== undefined ? { from: query.from } : {}),
    ...(query.to !== undefined ? { to: query.to } : {}),
    ...(query.categoryId !== undefined ? { categoryId: query.categoryId } : {}),
    ...(query.statut !== undefined ? { statut: query.statut } : {}),
    ...(query.search !== undefined ? { search: query.search } : {}),
  };
}

/**
 * Dépenses (DEP-01) et leurs catégories. Une dépense se saisit, se modifie, s'annule avec un motif :
 * elle ne s'efface jamais, une annulée ne compte plus dans les totaux. Le loyer et le transport ne
 * sont pas du coût de revient : ils sortent ici, pas des achats (RG-22).
 */
@Injectable()
export class ExpensesService {
  constructor(
    @Inject(EXPENSES_REPOSITORY)
    private readonly repository: IExpensesRepository,
  ) {}

  /* Catégories */

  listCategories(current: AuthenticatedUser): Promise<ExpenseCategoryDto[]> {
    return this.repository.listCategories(current.boutiqueId);
  }

  async createCategory(
    current: AuthenticatedUser,
    dto: CreateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    const nom = dto.nom.trim();
    await this.assertNameFree(current.boutiqueId, nom);
    return this.repository.createCategory(current.boutiqueId, nom);
  }

  async updateCategory(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    const nom = dto.nom?.trim();
    if (nom !== undefined) {
      await this.assertNameFree(current.boutiqueId, nom, id);
    }
    const row = await this.repository.updateCategory(id, current.boutiqueId, {
      ...(nom !== undefined ? { nom } : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    });
    if (row === null) {
      throw new NotFoundException('Catégorie de dépenses introuvable.');
    }
    return row;
  }

  private async assertNameFree(
    boutiqueId: string,
    nom: string,
    ignoreId?: string,
  ): Promise<void> {
    const wanted = normalizeName(nom);
    const clash = (await this.repository.listCategories(boutiqueId)).find(
      (c) => c.id !== ignoreId && normalizeName(c.nom) === wanted,
    );
    if (clash !== undefined) {
      throw new AppException({
        code: ErrorCode.NAME_ALREADY_USED,
        status: HttpStatus.CONFLICT,
        message: `Une catégorie « ${clash.nom} » existe déjà.`,
      });
    }
  }

  /* Dépenses */

  async list(
    current: AuthenticatedUser,
    query: ListExpensesQueryDto,
  ): Promise<PaginatedResult<ExpenseDto>> {
    const { items, total } = await this.repository.list(
      current.boutiqueId,
      filtersOf(query),
      { skip: query.skip, take: query.limit },
      {
        by: query.sortBy === 'montant' ? 'montant' : 'date',
        order: query.sortOrder,
      },
    );
    return new PaginatedResult({
      items: items.map(toDto),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async summary(
    current: AuthenticatedUser,
    query: ListExpensesQueryDto,
  ): Promise<ExpensesSummaryDto> {
    const totals = await this.repository.summary(
      current.boutiqueId,
      filtersOf(query),
    );
    return {
      total: Number(totals.total),
      nombre: totals.nombre,
      parCategorie: totals.parCategorie.map((g) => ({
        categoryId: g.categoryId,
        categorie: g.categorie,
        total: Number(g.total),
        nombre: g.nombre,
      })),
    };
  }

  async get(current: AuthenticatedUser, id: string): Promise<ExpenseDto> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Dépense introuvable.');
    }
    return toDto(row);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateExpenseDto,
    now: Date = new Date(),
  ): Promise<ExpenseDto> {
    const id = dto.id ?? randomUUID();
    // Rejouer la même dépense la renvoie telle quelle : jamais de doublon.
    const known = await this.repository.findById(id, current.boutiqueId);
    if (known !== null) {
      return toDto(known);
    }
    await this.requireActiveCategory(current, dto.categoryId);
    const row = await this.repository.create(current.boutiqueId, {
      id,
      categoryId: dto.categoryId,
      montant: BigInt(dto.montant),
      moyen: dto.moyen,
      date: dto.date,
      description: clean(dto.description),
      userId: current.userId,
      deviceId: current.deviceId,
      occurredAt: dto.occurredAt === undefined ? now : new Date(dto.occurredAt),
    });
    return toDto(row);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateExpenseDto,
  ): Promise<ExpenseDto> {
    if (dto.categoryId !== undefined) {
      await this.requireActiveCategory(current, dto.categoryId);
    }
    const changes: ExpenseChanges = {
      ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
      ...(dto.montant !== undefined ? { montant: BigInt(dto.montant) } : {}),
      ...(dto.moyen !== undefined ? { moyen: dto.moyen } : {}),
      ...(dto.date !== undefined ? { date: dto.date } : {}),
      ...(dto.description !== undefined
        ? { description: clean(dto.description) }
        : {}),
    };
    const outcome = await this.repository.update(
      id,
      current.boutiqueId,
      changes,
    );
    if (outcome.kind === 'notFound') {
      throw new NotFoundException('Dépense introuvable.');
    }
    if (outcome.kind === 'cancelled') {
      throw cancelled('Une dépense annulée ne se modifie plus.');
    }
    return toDto(outcome.row);
  }

  async cancel(
    current: AuthenticatedUser,
    id: string,
    dto: CancelExpenseDto,
    now: Date = new Date(),
  ): Promise<ExpenseDto> {
    const outcome = await this.repository.cancel(id, current.boutiqueId, {
      motif: dto.motif.trim(),
      userId: current.userId,
      now,
    });
    if (outcome === 'notFound') {
      throw new NotFoundException('Dépense introuvable.');
    }
    if (outcome === 'alreadyCancelled') {
      throw cancelled('Cette dépense est déjà annulée.');
    }
    return this.get(current, id);
  }

  private async requireActiveCategory(
    current: AuthenticatedUser,
    categoryId: string,
  ): Promise<void> {
    const category = await this.repository.findCategory(
      categoryId,
      current.boutiqueId,
    );
    if (category === null || !category.actif) {
      throw new BadRequestException(
        'Catégorie de dépenses introuvable ou désactivée.',
      );
    }
  }
}

function cancelled(message: string): AppException {
  return new AppException({
    code: ErrorCode.EXPENSE_CANCELLED,
    status: HttpStatus.CONFLICT,
    message,
  });
}
