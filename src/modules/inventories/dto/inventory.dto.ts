import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { StockCategoryDto } from '../../stock/dto/stock.dto';

export const INVENTORY_STATUSES = ['EN_COURS', 'VALIDE', 'ABANDONNE'] as const;
export type InventoryStatusValue = (typeof INVENTORY_STATUSES)[number];

/** Plafond de bon sens pour une quantité (un million d'unités). */
const MAX_QUANTITY = 1_000_000;

export class ListInventoriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Numéro (INV-003), note ou nom d’un produit compté.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: INVENTORY_STATUSES })
  @IsOptional()
  @IsIn(INVENTORY_STATUSES)
  statut?: InventoryStatusValue;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'desc';
}

export class CreateInventoryDto {
  @ApiPropertyOptional({
    description: 'Libellé libre : « Inventaire de fin d’année ».',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class SetCountDto {
  @ApiProperty({
    example: 30,
    description:
      'Quantité comptée, en unité de base. Entière si l’unité du produit ne se divise pas.',
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(MAX_QUANTITY)
  quantiteComptee!: number;
}

export class InventorySummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'INV-003' })
  numero!: string;

  @ApiProperty({ enum: INVENTORY_STATUSES })
  statut!: InventoryStatusValue;

  @ApiProperty({ nullable: true, type: String })
  note!: string | null;

  @ApiProperty({ example: 'Fodé' })
  creePar!: string;

  @ApiProperty({ nullable: true, type: String })
  validePar!: string | null;

  @ApiProperty({ description: 'Produits comptés.' })
  produits!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Produits dont le comptage diffère du stock ; vide tant que la session n’est pas validée.',
  })
  ecarts!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Somme des écarts au coût de revient, GNF ; vide tant que la session n’est pas validée.',
  })
  valeurEcart!: number | null;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ nullable: true, type: String })
  valideLe!: string | null;
}

export class InventoryLineDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty({ type: StockCategoryDto, nullable: true })
  categorie!: StockCategoryDto | null;

  @ApiProperty({ example: 'pièce' })
  unite!: string;

  @ApiProperty()
  decimale!: boolean;

  @ApiProperty({
    description:
      'Stock attendu. En cours : le stock du moment. Validé : le stock figé à la validation.',
  })
  quantiteTheorique!: number;

  @ApiProperty()
  quantiteComptee!: number;

  @ApiProperty({
    example: -4,
    description: 'Compté − théorique, en unité de base.',
  })
  ecart!: number;

  @ApiProperty({ example: -4000, description: 'Écart × coût de revient, GNF.' })
  valeurEcart!: number;
}

export class InventoryDetailDto extends InventorySummaryDto {
  @ApiProperty({ type: InventoryLineDto, isArray: true })
  lignes!: InventoryLineDto[];

  @ApiProperty({ description: 'Nombre de lignes dont l’écart n’est pas nul.' })
  nbEcarts!: number;

  @ApiProperty({ description: 'Somme des écarts au coût de revient, GNF.' })
  totalEcart!: number;
}
