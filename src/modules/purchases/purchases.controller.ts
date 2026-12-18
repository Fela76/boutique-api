import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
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
  CreatePurchaseDto,
  ListPurchasesQueryDto,
  PurchaseDetailDto,
  PurchaseSummaryDto,
  UpdatePurchaseDto,
} from './dto/purchase.dto';
import { PurchasesService } from './purchases.service';

@ApiTags('purchases')
@ApiBearerAuth()
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @RequirePermission('purchases.manage')
  @ApiOkResponse({
    type: PurchaseSummaryDto,
    isArray: true,
    description:
      'Les achats, du plus récent au plus ancien, avec ce qui est payé et reçu. Filtres : période, fournisseur, état de paiement, état de réception, recherche.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListPurchasesQueryDto,
  ): Promise<PaginatedResult<PurchaseSummaryDto>> {
    return this.purchases.list(user, query);
  }

  @Post()
  @RequirePermission('purchases.manage')
  @ApiCreatedResponse({
    type: PurchaseDetailDto,
    description:
      'Crée l’achat (ACH-0001…), ses lignes saisies en conditionnements, et son paiement initial. Le stock n’augmente qu’à la réception.',
  })
  @ApiBadRequestResponse({
    description:
      'Fournisseur, produit ou conditionnement introuvable ou désactivé.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'DECIMAL_NOT_ALLOWED : quantité décimale refusée (`details.unit`). PAYMENT_EXCEEDS_DEBT : le paiement dépasse le total (`details.resteDu`).',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    return this.purchases.create(user, dto);
  }

  @Put(':id')
  @RequirePermission('purchases.manage')
  @ApiOkResponse({
    type: PurchaseDetailDto,
    description:
      'Remplace les lignes, le fournisseur, la date et les notes d’un achat pas encore reçu. PURCHASE_NOT_EDITABLE (409) si une réception existe ou si le nouveau total est sous ce qui est payé.',
  })
  @ApiNotFoundResponse({ description: 'Achat introuvable.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    return this.purchases.update(user, id, dto);
  }

  @Get(':id')
  @RequirePermission('purchases.manage')
  @ApiOkResponse({ type: PurchaseDetailDto })
  @ApiNotFoundResponse({ description: 'Achat introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PurchaseDetailDto> {
    return this.purchases.get(user, id);
  }
}
