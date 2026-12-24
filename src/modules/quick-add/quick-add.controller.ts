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
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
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
  QuickAddResultDto,
  QuickAddSettingsDto,
  QuickAddStockDto,
  QuickCreateProductDto,
  ToCompleteItemDto,
  ToCompleteQueryDto,
} from './dto/quick-add.dto';
import { QuickAddService } from './quick-add.service';

@ApiTags('quick-add')
@ApiBearerAuth()
@Controller('quick-add')
export class QuickAddController {
  constructor(private readonly quickAdd: QuickAddService) {}

  @Post('products')
  @RequirePermission('products.quick-create')
  @ApiCreatedResponse({
    type: QuickAddResultDto,
    description:
      'Le produit est créé avec son stock de départ (mouvement ENTREE « Stock de départ »), dans la même transaction.',
  })
  @ApiConflictResponse({
    description:
      'PRODUCT_NAME_EXISTS : un produit actif porte déjà ce nom (`details.productId`). BARCODE_ALREADY_USED : code déjà pris.',
  })
  @ApiForbiddenResponse({
    description:
      'Un vendeur ne peut envoyer ni prix d’achat, ni prix de vente, ni fournisseur.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'DECIMAL_NOT_ALLOWED : l’unité se compte en entiers.',
  })
  createProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: QuickCreateProductDto,
  ): Promise<QuickAddResultDto> {
    return this.quickAdd.createProduct(user, dto);
  }

  @Post('stock')
  @RequirePermission('stock.quick-add')
  @ApiCreatedResponse({
    type: QuickAddResultDto,
    description:
      'Patron avec prix : un achat « arrivé et payé » (origine AJOUT_RAPIDE). Sinon : un mouvement ENTREE « Arrivage », produit signalé dans « À compléter ».',
  })
  @ApiForbiddenResponse({
    description: 'Un vendeur ne peut envoyer ni prix ni fournisseur.',
  })
  @ApiNotFoundResponse({ description: 'Produit introuvable ou désactivé.' })
  addStock(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: QuickAddStockDto,
  ): Promise<QuickAddResultDto> {
    return this.quickAdd.addStock(user, dto);
  }

  @Get('settings')
  @RequirePermission('products.write')
  @ApiOkResponse({ type: QuickAddSettingsDto })
  settings(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuickAddSettingsDto> {
    return this.quickAdd.defaultThreshold(user);
  }

  @Patch('settings')
  @RequirePermission('boutique.write')
  @ApiOkResponse({ type: QuickAddSettingsDto })
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: QuickAddSettingsDto,
  ): Promise<QuickAddSettingsDto> {
    return this.quickAdd.setDefaultThreshold(user, dto);
  }

  @Get('to-complete')
  @RequirePermission('products.write')
  @ApiOkResponse({
    type: ToCompleteItemDto,
    isArray: true,
    description:
      'Produits à regarder : sans prix d’achat, sans seuil, ajoutés par un vendeur, arrivages.',
  })
  toComplete(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ToCompleteQueryDto,
  ): Promise<PaginatedResult<ToCompleteItemDto>> {
    return this.quickAdd.toComplete(user, query);
  }

  @Post('to-complete/:id/seen')
  @RequirePermission('products.write')
  @ApiOkResponse({
    description: 'Le produit sort de la liste « À compléter ».',
  })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  async seen(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ id: string }> {
    await this.quickAdd.markSeen(user, id);
    return { id };
  }
}
