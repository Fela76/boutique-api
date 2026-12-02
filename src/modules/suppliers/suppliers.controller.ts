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
  CreateSupplierDto,
  ListSuppliersQueryDto,
  SupplierDto,
  SuppliersSummaryDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';
import { SuppliersService } from './suppliers.service';

@ApiTags('suppliers')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @RequirePermission('suppliers.manage')
  @ApiOkResponse({
    type: SupplierDto,
    isArray: true,
    description:
      'Liste paginée avec ce qu’on doit à chacun. Recherche (nom, contact, quartier, téléphone), filtre « avec dette », tri par nom ou par dette.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListSuppliersQueryDto,
  ): Promise<PaginatedResult<SupplierDto>> {
    return this.suppliers.list(user, query);
  }

  /** Déclarée avant `:id` : sinon « summary » serait lu comme un identifiant. */
  @Get('summary')
  @RequirePermission('suppliers.manage')
  @ApiOkResponse({
    type: SuppliersSummaryDto,
    description:
      'Le total dû à tous les fournisseurs, et à combien d’entre eux.',
  })
  summary(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SuppliersSummaryDto> {
    return this.suppliers.summary(user);
  }

  @Get(':id')
  @RequirePermission('suppliers.manage')
  @ApiOkResponse({ type: SupplierDto })
  @ApiNotFoundResponse({ description: 'Fournisseur introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SupplierDto> {
    return this.suppliers.get(user, id);
  }

  @Post()
  @RequirePermission('suppliers.manage')
  @ApiCreatedResponse({ type: SupplierDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSupplierDto,
  ): Promise<SupplierDto> {
    return this.suppliers.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission('suppliers.manage')
  @ApiOkResponse({
    type: SupplierDto,
    description:
      'Modifie la fiche ou la désactive (`actif: false`). Une fiche ne se supprime jamais.',
  })
  @ApiNotFoundResponse({ description: 'Fournisseur introuvable.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ): Promise<SupplierDto> {
    return this.suppliers.update(user, id, dto);
  }
}
