import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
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
import type { AuthenticatedUser } from '../../types/auth';
import {
  PackagingResponseDto,
  ReplacePackagingsDto,
} from './dto/packaging.dto';
import { ProductPackagingsService } from './product-packagings.service';

@ApiTags('products')
@ApiBearerAuth()
@Controller('products/:id/packagings')
export class ProductPackagingsController {
  constructor(private readonly packagings: ProductPackagingsService) {}

  @Get()
  @RequirePermission('products.read')
  @ApiOkResponse({
    type: PackagingResponseDto,
    isArray: true,
    description: 'Conditionnements actifs, du plus petit au plus grand.',
  })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PackagingResponseDto[]> {
    return this.packagings.list(user, id);
  }

  @Put()
  @RequirePermission('products.write')
  @ApiOkResponse({
    type: PackagingResponseDto,
    isArray: true,
    description:
      'Remplace la liste. Un conditionnement absent est désactivé, jamais supprimé. Renvoie la liste obtenue.',
  })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  @ApiConflictResponse({
    description:
      'NAME_ALREADY_USED (nom en double) ou BARCODE_ALREADY_USED (`details.productId`).',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'PACKAGING_INVALID_QUANTITY : un nombre entier d’unités, supérieur à 1.',
  })
  replace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplacePackagingsDto,
  ): Promise<PackagingResponseDto[]> {
    return this.packagings.replace(user, id, dto);
  }
}
