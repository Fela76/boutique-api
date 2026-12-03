import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import {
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
import { ExpensesService } from './expenses.service';

@ApiTags('expense-categories')
@ApiBearerAuth()
@Controller('expense-categories')
export class ExpenseCategoriesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @RequirePermission('expenses.manage')
  @ApiOkResponse({
    type: ExpenseCategoryDto,
    isArray: true,
    description:
      'Toutes les catégories, actives ou non, triées par nom, avec leur nombre de dépenses.',
  })
  list(@CurrentUser() user: AuthenticatedUser): Promise<ExpenseCategoryDto[]> {
    return this.expenses.listCategories(user);
  }

  @Post()
  @RequirePermission('expenses.manage')
  @ApiCreatedResponse({ type: ExpenseCategoryDto })
  @ApiConflictResponse({
    description: 'NAME_ALREADY_USED : ce nom existe déjà.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    return this.expenses.createCategory(user, dto);
  }

  @Patch(':id')
  @RequirePermission('expenses.manage')
  @ApiOkResponse({ type: ExpenseCategoryDto })
  @ApiNotFoundResponse({ description: 'Catégorie introuvable.' })
  @ApiConflictResponse({
    description: 'NAME_ALREADY_USED : ce nom existe déjà.',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    return this.expenses.updateCategory(user, id, dto);
  }
}

@ApiTags('expenses')
@ApiBearerAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @RequirePermission('expenses.manage')
  @ApiOkResponse({
    type: ExpenseDto,
    isArray: true,
    description:
      'Liste paginée, la plus récente d’abord. Période, catégorie, statut (actives, annulées), recherche, tri par date ou montant.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListExpensesQueryDto,
  ): Promise<PaginatedResult<ExpenseDto>> {
    return this.expenses.list(user, query);
  }

  /** Déclarée avant `:id` : sinon « summary » serait lu comme un identifiant. */
  @Get('summary')
  @RequirePermission('expenses.manage')
  @ApiOkResponse({
    type: ExpensesSummaryDto,
    description:
      'Total des dépenses actives et totaux par catégorie, mêmes filtres que la liste.',
  })
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListExpensesQueryDto,
  ): Promise<ExpensesSummaryDto> {
    return this.expenses.summary(user, query);
  }

  @Get(':id')
  @RequirePermission('expenses.manage')
  @ApiOkResponse({ type: ExpenseDto })
  @ApiNotFoundResponse({ description: 'Dépense introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ExpenseDto> {
    return this.expenses.get(user, id);
  }

  @Post()
  @RequirePermission('expenses.manage')
  @ApiCreatedResponse({
    type: ExpenseDto,
    description:
      'Enregistre une dépense (DEP-01). Rejouer le même `id` la renvoie sans la dupliquer.',
  })
  @ApiBadRequestResponse({
    description: 'Catégorie introuvable ou désactivée.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateExpenseDto,
  ): Promise<ExpenseDto> {
    return this.expenses.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission('expenses.manage')
  @ApiOkResponse({ type: ExpenseDto })
  @ApiNotFoundResponse({ description: 'Dépense introuvable.' })
  @ApiConflictResponse({
    description: 'EXPENSE_CANCELLED : une dépense annulée ne se modifie plus.',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseDto,
  ): Promise<ExpenseDto> {
    return this.expenses.update(user, id, dto);
  }

  @Post(':id/cancel')
  @RequirePermission('expenses.manage')
  @ApiCreatedResponse({
    type: ExpenseDto,
    description:
      'Annule la dépense avec un motif. Elle reste visible, marquée annulée, et ne compte plus dans les totaux.',
  })
  @ApiNotFoundResponse({ description: 'Dépense introuvable.' })
  @ApiConflictResponse({ description: 'EXPENSE_CANCELLED : déjà annulée.' })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelExpenseDto,
  ): Promise<ExpenseDto> {
    return this.expenses.cancel(user, id, dto);
  }
}
