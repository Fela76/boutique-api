import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import {
  CancelSaleDto,
  ExportSalesQueryDto,
  ListSalesQueryDto,
  SaleListItemDto,
  SalesSummaryDto,
} from './dto/sale-admin.dto';
import { CreateSaleDto, SaleDto } from './dto/sale.dto';
import { SalesAdminService } from './sales-admin.service';
import { SalesExportService } from './sales-export.service';
import { SalesService } from './sales.service';

@ApiTags('sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly admin: SalesAdminService,
    private readonly exporter: SalesExportService,
  ) {}

  @Get()
  @RequirePermission('sales.read-own')
  @ApiOkResponse({
    type: SaleListItemDto,
    isArray: true,
    description:
      'Les ventes, la plus récente d’abord, avec période, recherche (numéro, client, produit), produit scanné et statut. Le vendeur ne voit que les siennes (VTE-10, HIS-01).',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListSalesQueryDto,
  ): Promise<PaginatedResult<SaleListItemDto>> {
    return this.admin.list(user, query);
  }

  /** Déclarée avant `:id` : sinon « summary » serait lu comme un identifiant. */
  @Get('summary')
  @RequirePermission('sales.read-own')
  @ApiOkResponse({
    type: SalesSummaryDto,
    description:
      'Nombre, total, encaissé, crédit et remises des ventes validées qui correspondent aux mêmes filtres que la liste (RG-10 : hors annulées).',
  })
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListSalesQueryDto,
  ): Promise<SalesSummaryDto> {
    return this.admin.summary(user, query);
  }

  @Post()
  @RequirePermission('sales.create')
  @ApiCreatedResponse({
    type: SaleDto,
    description:
      'Enregistre la vente : prix et coût figés (RG-05), stock réduit par un mouvement VENTE par ligne, numéro de reçu de l’appareil (A1-000042). Rejouer la même vente (`id`) la renvoie sans la dupliquer.',
  })
  @ApiBadRequestResponse({
    description: 'Produit, conditionnement ou client introuvable ou désactivé.',
  })
  @ApiForbiddenResponse({
    description:
      'DISCOUNT_ABOVE_LIMIT : remise au-dessus du plafond du vendeur (`details.plafondPct`).',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'Paiements au-dessus du total, vente à crédit sans client, DECIMAL_NOT_ALLOWED (`details.unit`).',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSaleDto,
  ): Promise<SaleDto> {
    return this.sales.create(user, dto);
  }

  @Get('by-number/:numero')
  @RequirePermission('sales.read-own')
  @ApiOkResponse({
    type: SaleDto,
    description:
      'La vente dont le reçu porte ce numéro (lu depuis le QR code). Mêmes droits que la lecture par identifiant.',
  })
  @ApiNotFoundResponse({ description: 'Aucune vente avec ce numéro.' })
  @ApiForbiddenResponse({ description: 'Ce n’est pas la vente de ce vendeur.' })
  getByNumero(
    @CurrentUser() user: AuthenticatedUser,
    @Param('numero') numero: string,
  ): Promise<SaleDto> {
    return this.sales.getByNumero(user, numero);
  }

  /** Déclarée avant `:id` : sinon « export » serait lu comme un identifiant. */
  @Get('export')
  @RequirePermission('sales.export')
  @ApiProduces(
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({
    description:
      'La liste filtrée (mêmes filtres et tri que `GET /sales`) en PDF ou en Excel, 5 000 lignes au plus (HIS-03). Admin seulement.',
    schema: { type: 'string', format: 'binary' },
  })
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ExportSalesQueryDto,
  ): Promise<StreamableFile> {
    const file = await this.exporter.export(user, query);
    return new StreamableFile(file.content, {
      type: file.type,
      disposition: `attachment; filename="${file.filename}"`,
    });
  }

  @Post(':id/cancel')
  @RequirePermission('sales.cancel')
  @ApiCreatedResponse({
    type: SaleDto,
    description:
      'Annule la vente avec un motif (RG-11) : elle reste visible, le stock est remis par un mouvement par ligne, la dette éventuelle disparaît. Admin seulement.',
  })
  @ApiNotFoundResponse({ description: 'Vente introuvable.' })
  @ApiConflictResponse({
    description: 'SALE_ALREADY_CANCELLED : la vente est déjà annulée.',
  })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSaleDto,
  ): Promise<SaleDto> {
    return this.admin.cancel(user, id, dto);
  }

  @Get(':id')
  @RequirePermission('sales.read-own')
  @ApiOkResponse({
    type: SaleDto,
    description:
      'Une vente. Le vendeur ne voit que les siennes ; l’admin les voit toutes.',
  })
  @ApiNotFoundResponse({ description: 'Vente introuvable.' })
  @ApiForbiddenResponse({ description: 'Ce n’est pas la vente de ce vendeur.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SaleDto> {
    return this.sales.get(user, id);
  }
}
