import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import {
  ListStockQueryDto,
  StockItemDto,
  StockSummaryDto,
} from './dto/stock.dto';
import { StockService } from './stock.service';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get()
  @RequirePermission('stock.read')
  @ApiOkResponse({
    type: StockItemDto,
    isArray: true,
    description:
      'Le stock des produits actifs : quantité en unité de base, état (normal, faible, épuisé, négatif), bientôt périmé, valeur au coût de revient. Recherche, filtres, tri, pagination.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStockQueryDto,
  ): Promise<PaginatedResult<StockItemDto>> {
    return this.stock.list(user, query);
  }

  /** Déclarée avant toute route `:id` future : « summary » ne doit pas être lu comme un identifiant. */
  @Get('summary')
  @RequirePermission('stock.read')
  @ApiOkResponse({
    type: StockSummaryDto,
    description:
      'Valeur totale du stock au coût de revient, par catégorie, et nombre de produits par état.',
  })
  summary(@CurrentUser() user: AuthenticatedUser): Promise<StockSummaryDto> {
    return this.stock.summary(user);
  }
}
