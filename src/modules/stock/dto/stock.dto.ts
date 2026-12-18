import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const STOCK_STATES = ['NORMAL', 'FAIBLE', 'EPUISE', 'NEGATIF'] as const;
export const STOCK_SORT_KEYS = ['nom', 'stock', 'createdAt'] as const;
export type StockSortKey = (typeof STOCK_SORT_KEYS)[number];

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class ListStockQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Nom ou code-barres.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({
    description: 'Seulement les produits sans fournisseur.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  sansFournisseur?: boolean;

  @ApiPropertyOptional({ enum: STOCK_STATES })
  @IsOptional()
  @IsIn(STOCK_STATES)
  etatStock?: (typeof STOCK_STATES)[number];

  @ApiPropertyOptional({
    description:
      'Seulement les produits en stock dont la date de péremption tombe dans les 30 jours (STK-09).',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  bientotPerime?: boolean;

  @ApiPropertyOptional({ enum: STOCK_SORT_KEYS, default: 'nom' })
  @IsOptional()
  @IsIn(STOCK_SORT_KEYS)
  override sortBy: StockSortKey = 'nom';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'asc';
}

export class StockUnitDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'pièce' })
  nom!: string;

  @ApiProperty()
  decimale!: boolean;
}

export class StockCategoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;
}

export class StockPackagingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Carton' })
  nom!: string;

  @ApiProperty({ example: 24, description: 'Unités de base contenues.' })
  quantiteBase!: number;
}

export class StockItemDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty({ type: StockUnitDto })
  unite!: StockUnitDto;

  @ApiProperty({ type: StockCategoryDto, nullable: true })
  categorie!: StockCategoryDto | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  fournisseurId!: string | null;

  @ApiProperty({ example: 34, description: 'Stock en unité de base.' })
  stock!: number;

  @ApiProperty({ example: 5 })
  seuilAlerte!: number;

  @ApiProperty({ enum: STOCK_STATES })
  etat!: (typeof STOCK_STATES)[number];

  @ApiProperty({
    description:
      'Date de péremption dans les 30 jours (ou passée), stock positif.',
  })
  bientotPerime!: boolean;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-03-31',
    description: 'Date de péremption, AAAA-MM-JJ.',
  })
  datePeremption!: string | null;

  @ApiProperty({
    example: 61200,
    description:
      'Valeur au coût de revient, en GNF : stock positif × coût. Zéro si le stock est vide ou négatif.',
  })
  valeur!: number;

  @ApiProperty({ type: StockPackagingDto, isArray: true })
  conditionnements!: StockPackagingDto[];
}

export class StockCategorySummaryDto {
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  categoryId!: string | null;

  @ApiProperty({
    example: 'Hygiène',
    description: '« Sans catégorie » si vide.',
  })
  nom!: string;

  @ApiProperty()
  produits!: number;

  @ApiProperty({ description: 'GNF.' })
  valeur!: number;
}

export class StockStatesCountDto {
  @ApiProperty()
  normal!: number;

  @ApiProperty()
  faible!: number;

  @ApiProperty()
  epuise!: number;

  @ApiProperty()
  negatif!: number;
}

export class StockSummaryDto {
  @ApiProperty({
    description: 'Valeur totale du stock au coût de revient, GNF.',
  })
  valeurTotale!: number;

  @ApiProperty({ description: 'Produits actifs.' })
  produits!: number;

  @ApiProperty({ type: StockStatesCountDto })
  etats!: StockStatesCountDto;

  @ApiProperty({ description: 'Produits en stock bientôt périmés.' })
  bientotPerimes!: number;

  @ApiProperty({
    description:
      'Produits à commander : stock au seuil d’alerte ou en dessous (faible, épuisé ou négatif).',
  })
  aCommander!: number;

  @ApiProperty({ type: StockCategorySummaryDto, isArray: true })
  parCategorie!: StockCategorySummaryDto[];
}
