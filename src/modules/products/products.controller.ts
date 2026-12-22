import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiConflictResponse,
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
  CreateProductDto,
  ListProductsQueryDto,
  ProductResponseDto,
  ScanResultDto,
  UpdateProductDto,
} from './dto/product.dto';
import { CatalogItemDto, CatalogQueryDto } from './dto/catalog.dto';
import { ProductsService } from './products.service';

const BARCODE_USED =
  'BARCODE_ALREADY_USED : ce code appartient déjà à un produit actif (`details.productId`).';
const DECIMAL =
  'DECIMAL_NOT_ALLOWED : l’unité se compte en entiers (`details.unit`).';

@ApiTags('products')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermission('products.read')
  @ApiOkResponse({
    type: ProductResponseDto,
    isArray: true,
    description:
      'Liste paginée. Filtres : recherche, catégorie, fournisseur (ou sans), état du stock, actif. Les coûts n’apparaissent qu’avec `products.read-cost`.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProductsQueryDto,
  ): Promise<PaginatedResult<ProductResponseDto>> {
    return this.products.list(user, query);
  }

  /** Déclarée avant `:id` : sinon « catalog » serait lu comme un identifiant. */
  @Get('catalog')
  @RequirePermission('products.read')
  @ApiOkResponse({
    type: CatalogItemDto,
    isArray: true,
    description:
      'Le catalogue actif, 500 produits par page au plus, avec conditionnements et stock : de quoi le copier sur l’appareil pour travailler sans Internet. Sans `products.read-cost`, aucun coût (SYN-04).',
  })
  catalog(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CatalogQueryDto,
  ): Promise<PaginatedResult<CatalogItemDto>> {
    return this.products.catalog(user, query);
  }

  /** Déclarée avant `:id` : sinon « by-barcode » serait lu comme un identifiant. */
  @Get('by-barcode/:code')
  @RequirePermission('products.read')
  @ApiOkResponse({
    type: ScanResultDto,
    description:
      'Trouve un produit actif par son code, ou par celui d’un de ses conditionnements (alors `conditionnement` est renseigné).',
  })
  @ApiNotFoundResponse({ description: 'Aucun produit actif avec ce code.' })
  findByBarcode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('code') code: string,
  ): Promise<ScanResultDto> {
    return this.products.findByBarcode(user, code);
  }

  @Get(':id/image')
  @RequirePermission('products.read')
  @ApiOkResponse({
    description:
      'La photo du produit (octets). Adresse versionnée (`?v=`) : le navigateur et le service worker la gardent pour toujours. Une photo hébergée ailleurs (Cloudinary) est renvoyée par une redirection.',
  })
  @ApiNotFoundResponse({ description: 'Produit ou photo introuvable.' })
  async image(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const found = await this.products.image(user, id);
    if ('redirect' in found) {
      res.redirect(302, found.redirect);
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('Content-Type', found.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Une image ouverte seule (même un SVG) ne peut exécuter aucun script.
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
    res.send(found.bytes);
  }

  @Get(':id')
  @RequirePermission('products.read')
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductResponseDto> {
    return this.products.get(user, id);
  }

  @Post()
  @RequirePermission('products.write')
  @ApiCreatedResponse({ type: ProductResponseDto })
  @ApiConflictResponse({ description: BARCODE_USED })
  @ApiUnprocessableEntityResponse({ description: DECIMAL })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ): Promise<ProductResponseDto> {
    return this.products.create(user, dto);
  }

  @Post(':id/internal-code')
  @HttpCode(200)
  @RequirePermission('products.write')
  @ApiOkResponse({
    type: ProductResponseDto,
    description:
      'Donne au produit un code EAN-13 interne (préfixe 2, clé de contrôle valide, unique dans la boutique).',
  })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  @ApiConflictResponse({
    description: 'Le produit a déjà un code-barres : il n’est jamais écrasé.',
  })
  generateInternalCode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductResponseDto> {
    return this.products.generateInternalCode(user, id);
  }

  @Patch(':id')
  @RequirePermission('products.write')
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  @ApiConflictResponse({ description: BARCODE_USED })
  @ApiUnprocessableEntityResponse({ description: DECIMAL })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductResponseDto> {
    return this.products.update(user, id, dto);
  }
}
