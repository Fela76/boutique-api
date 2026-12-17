import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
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
  CreateInventoryDto,
  InventoryDetailDto,
  InventoryLineDto,
  InventorySummaryDto,
  ListInventoriesQueryDto,
  SetCountDto,
} from './dto/inventory.dto';
import { InventoriesService } from './inventories.service';

const CLOSED =
  'INVENTORY_CLOSED : la session est validée ou abandonnée, elle ne se modifie plus.';

@ApiTags('inventories')
@ApiBearerAuth()
@Controller('inventories')
export class InventoriesController {
  constructor(private readonly inventories: InventoriesService) {}

  @Get()
  @RequirePermission('inventories.manage')
  @ApiOkResponse({
    type: InventorySummaryDto,
    isArray: true,
    description:
      'L’historique des inventaires, du plus récent au plus ancien. Recherche par numéro, note ou produit compté.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListInventoriesQueryDto,
  ): Promise<PaginatedResult<InventorySummaryDto>> {
    return this.inventories.list(user, query);
  }

  @Post()
  @RequirePermission('inventories.manage')
  @ApiCreatedResponse({ type: InventoryDetailDto })
  @ApiConflictResponse({
    description:
      'INVENTORY_ALREADY_OPEN : une session est déjà en cours (`details.inventoryId`).',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateInventoryDto,
  ): Promise<InventoryDetailDto> {
    return this.inventories.create(user, dto);
  }

  @Get(':id')
  @RequirePermission('inventories.manage')
  @ApiOkResponse({
    type: InventoryDetailDto,
    description:
      'La session et ses lignes. En cours : l’écart se calcule avec le stock à l’heure du comptage. Validée : les chiffres sont ceux figés à la validation.',
  })
  @ApiNotFoundResponse({ description: 'Inventaire introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InventoryDetailDto> {
    return this.inventories.get(user, id);
  }

  @Put(':id/items/:productId')
  @RequirePermission('inventories.manage')
  @ApiOkResponse({
    type: InventoryLineDto,
    description: 'Ajoute le produit à la session, ou remplace son comptage.',
  })
  @ApiNotFoundResponse({ description: 'Inventaire ou produit introuvable.' })
  @ApiConflictResponse({ description: CLOSED })
  @ApiUnprocessableEntityResponse({
    description:
      'DECIMAL_NOT_ALLOWED : l’unité se compte en entiers (`details.unit`).',
  })
  setCount(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetCountDto,
  ): Promise<InventoryLineDto> {
    return this.inventories.setCount(user, id, productId, dto);
  }

  @Delete(':id/items/:productId')
  @HttpCode(204)
  @RequirePermission('inventories.manage')
  @ApiNoContentResponse({
    description: 'Le produit n’est plus dans la session.',
  })
  @ApiNotFoundResponse({ description: 'Inventaire ou ligne introuvable.' })
  @ApiConflictResponse({ description: CLOSED })
  removeCount(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<void> {
    return this.inventories.removeCount(user, id, productId);
  }

  @Post(':id/validate')
  @HttpCode(200)
  @RequirePermission('inventories.manage')
  @ApiOkResponse({
    type: InventoryDetailDto,
    description:
      'Fige le stock théorique de chaque ligne et crée un mouvement « Inventaire » par écart non nul, en une seule transaction.',
  })
  @ApiNotFoundResponse({ description: 'Inventaire introuvable.' })
  @ApiConflictResponse({ description: CLOSED })
  @ApiUnprocessableEntityResponse({
    description: 'Aucun produit compté : rien à valider.',
  })
  validate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InventoryDetailDto> {
    return this.inventories.validate(user, id);
  }

  @Post(':id/abandon')
  @HttpCode(200)
  @RequirePermission('inventories.manage')
  @ApiOkResponse({
    type: InventoryDetailDto,
    description: 'Abandonne la session : le stock n’est pas touché.',
  })
  @ApiNotFoundResponse({ description: 'Inventaire introuvable.' })
  @ApiConflictResponse({ description: CLOSED })
  abandon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InventoryDetailDto> {
    return this.inventories.abandon(user, id);
  }
}
