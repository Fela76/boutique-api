import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { CreateSaleDto, SaleDto } from './dto/sale.dto';
import { SalesService } from './sales.service';

@ApiTags('sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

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
