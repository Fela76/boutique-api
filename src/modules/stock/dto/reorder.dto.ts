import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { STOCK_STATES, StockCategoryDto, StockUnitDto } from './stock.dto';

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class ReorderQueryDto {
  @ApiPropertyOptional({ description: 'Nom du produit ou du fournisseur.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({
    description: 'Seulement les produits sans fournisseur principal (RG-23).',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  sansFournisseur?: boolean;
}

export class ReorderPackagingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Carton' })
  nom!: string;

  @ApiProperty({ example: 24, description: 'Unités de base contenues.' })
  quantiteBase!: number;
}

export class ReorderProposalDto {
  @ApiProperty({
    example: 2,
    description:
      'Nombre de conditionnements à commander (d’unités de base s’il n’y a pas de conditionnement).',
  })
  quantite!: number;

  @ApiProperty({
    type: ReorderPackagingDto,
    nullable: true,
    description:
      'Le plus grand conditionnement actif ; absent : on commande à l’unité.',
  })
  conditionnement!: ReorderPackagingDto | null;

  @ApiProperty({
    example: 48,
    description: 'Total proposé, en unité de base.',
  })
  quantiteBase!: number;
}

export class ReorderLineDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty({ type: StockCategoryDto, nullable: true })
  categorie!: StockCategoryDto | null;

  @ApiProperty({ type: StockUnitDto })
  unite!: StockUnitDto;

  @ApiProperty({ description: 'Stock en unité de base.' })
  stock!: number;

  @ApiProperty()
  seuilAlerte!: number;

  @ApiProperty({ enum: STOCK_STATES })
  etat!: (typeof STOCK_STATES)[number];

  @ApiProperty({ type: ReorderProposalDto })
  proposition!: ReorderProposalDto;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Coût estimé de la proposition au coût de revient, GNF ; absent si le coût du produit n’est pas connu.',
  })
  cout!: number | null;
}

export class ReorderGroupDto {
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  fournisseurId!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Absent pour le groupe « Sans fournisseur ».',
  })
  fournisseur!: string | null;

  @ApiProperty()
  produits!: number;

  @ApiProperty({ description: 'Coût estimé du groupe, GNF.' })
  total!: number;

  @ApiProperty({ type: ReorderLineDto, isArray: true })
  lignes!: ReorderLineDto[];
}

export class ReorderDto {
  @ApiProperty({ description: 'Produits à commander, tous groupes confondus.' })
  produits!: number;

  @ApiProperty({ description: 'Coût estimé de tout, GNF.' })
  total!: number;

  @ApiProperty({ type: ReorderGroupDto, isArray: true })
  groupes!: ReorderGroupDto[];
}
