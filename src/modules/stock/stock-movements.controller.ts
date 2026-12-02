import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import {
  ListMovementsQueryDto,
  MovementDto,
  ReverseMovementDto,
} from './dto/movement.dto';
import { StockMovementsService } from './stock-movements.service';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock/movements')
export class StockMovementsController {
  constructor(private readonly movements: StockMovementsService) {}

  @Get()
  @RequirePermission('stock.read')
  @ApiOkResponse({
    type: MovementDto,
    isArray: true,
    description:
      'Les mouvements de stock, du plus récent au plus ancien. Filtres : produit, type, utilisateur, période, nom du produit.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListMovementsQueryDto,
  ): Promise<PaginatedResult<MovementDto>> {
    return this.movements.list(user, query);
  }

  @Get(':id')
  @RequirePermission('stock.read')
  @ApiOkResponse({ type: MovementDto })
  @ApiNotFoundResponse({ description: 'Mouvement introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MovementDto> {
    return this.movements.get(user, id);
  }

  @Post(':id/reverse')
  @HttpCode(200)
  @RequirePermission('stock.reverse')
  @ApiOkResponse({
    type: MovementDto,
    description:
      'Le mouvement inverse créé. L’original reste, lié à lui (RG-25).',
  })
  @ApiNotFoundResponse({ description: 'Mouvement introuvable.' })
  @ApiConflictResponse({
    description:
      'MOVEMENT_ALREADY_REVERSED : déjà annulé (`details.reversedById`).',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'MOVEMENT_NOT_REVERSIBLE : mouvement de vente, d’inventaire ou déjà inverse.',
  })
  reverse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseMovementDto,
  ): Promise<MovementDto> {
    return this.movements.reverse(user, id, dto);
  }
}
