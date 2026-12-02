import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { ReorderDto, ReorderQueryDto } from './dto/reorder.dto';
import { StockReorderService } from './stock-reorder.service';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock/reorder')
export class StockReorderController {
  constructor(private readonly reorder: StockReorderService) {}

  @Get()
  @RequirePermission('stock.read')
  @ApiOkResponse({
    type: ReorderDto,
    description:
      'Les produits actifs au seuil d’alerte ou en dessous, groupés par fournisseur principal (« Sans fournisseur » en dernier). Quantité proposée : de quoi remonter à 2 × le seuil, en conditionnements entiers.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReorderQueryDto,
  ): Promise<ReorderDto> {
    return this.reorder.list(user, query);
  }
}
