import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Une page du catalogue : jusqu'à 500 produits, pour copier toute la boutique en quelques appels. */
export const CATALOG_MAX_PAGE_SIZE = 500;

export class CatalogQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: CATALOG_MAX_PAGE_SIZE,
    default: CATALOG_MAX_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CATALOG_MAX_PAGE_SIZE)
  limit: number = CATALOG_MAX_PAGE_SIZE;

  get skip(): number {
    return (this.page - 1) * this.limit;
  }
}

export class CatalogPackagingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Carton' })
  nom!: string;

  @ApiProperty({ example: 24 })
  quantiteBase!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix de gros, en GNF.',
  })
  prixVente!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  prixMin!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix indicatif GROS, en GNF.',
  })
  prixGros!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF.',
  })
  prixMinGros!: number | null;

  @ApiProperty({ nullable: true, type: String })
  codeBarres!: string | null;
}

/** Un produit tel qu'on le copie sur l'appareil pour travailler sans Internet. */
export class CatalogItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ format: 'uuid' })
  unitId!: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  categoryId!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  supplierId!: string | null;

  @ApiProperty({ description: 'GNF, par unité de base.' })
  prixVente!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  prixMin!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix indicatif GROS, en GNF.',
  })
  prixGros!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF.',
  })
  prixMinGros!: number | null;

  @ApiPropertyOptional({
    description:
      'GNF. Absent sans la permission `products.read-cost` (SYN-04).',
  })
  prixAchat?: number;

  @ApiPropertyOptional({
    description:
      'GNF. Absent sans la permission `products.read-cost` (SYN-04).',
  })
  coutRevient?: number;

  @ApiProperty()
  seuilAlerte!: number;

  @ApiProperty({ nullable: true, type: String })
  codeBarres!: string | null;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty({ format: 'date-time', description: 'Date d’ajout du produit.' })
  createdAt!: string;

  @ApiProperty({ description: 'Stock en unité de base.' })
  stock!: number;

  @ApiProperty({
    type: CatalogPackagingDto,
    isArray: true,
    description: 'Conditionnements actifs, du plus petit au plus grand.',
  })
  conditionnements!: CatalogPackagingDto[];
}
