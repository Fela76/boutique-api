import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { SALE_PAYMENT_METHODS, SALE_STATUSES } from './sale.dto';

export const SALE_SORT_KEYS = ['date', 'total'] as const;
export type SaleSortKey = (typeof SALE_SORT_KEYS)[number];
export const SALE_TYPES = ['COMPTANT', 'CREDIT'] as const;

/** Plafond de bon sens pour un montant en GNF (mille milliards). */
const MAX_AMOUNT = 1_000_000_000_000;

export class ListSalesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-02T00:00:00.000Z',
    description: 'Début de la période (inclus).',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-02T23:59:59.999Z',
    description: 'Fin de la période (incluse).',
  })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    description: 'Numéro du reçu, nom du client ou nom d’un produit vendu.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Les ventes qui contiennent ce produit (scan d’un code-barres).',
  })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({ enum: SALE_STATUSES })
  @IsOptional()
  @IsIn(SALE_STATUSES)
  statut?: (typeof SALE_STATUSES)[number];

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Les ventes de ce vendeur (admin ; un vendeur ne voit que les siennes).',
  })
  @IsOptional()
  @IsUUID()
  vendeurId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Les ventes faites sur cet appareil.',
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @ApiPropertyOptional({
    enum: SALE_PAYMENT_METHODS,
    description: 'Les ventes payées, en tout ou en partie, avec ce moyen.',
  })
  @IsOptional()
  @IsIn(SALE_PAYMENT_METHODS)
  moyen?: (typeof SALE_PAYMENT_METHODS)[number];

  @ApiPropertyOptional({
    enum: SALE_TYPES,
    description: 'Comptant : rien n’est dû ; crédit : il reste un montant dû.',
  })
  @IsOptional()
  @IsIn(SALE_TYPES)
  type?: (typeof SALE_TYPES)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Les ventes qui contiennent un produit de cette catégorie.',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Total minimum, GNF.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  minTotal?: number;

  @ApiPropertyOptional({ description: 'Total maximum, GNF.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  maxTotal?: number;

  @ApiPropertyOptional({ enum: SALE_SORT_KEYS, default: 'date' })
  @IsOptional()
  @IsIn(SALE_SORT_KEYS)
  override sortBy: SaleSortKey = 'date';
}

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;

export class ExportSalesQueryDto extends ListSalesQueryDto {
  @ApiProperty({ enum: EXPORT_FORMATS })
  @IsIn(EXPORT_FORMATS)
  format!: (typeof EXPORT_FORMATS)[number];
}

export class CancelSaleDto {
  @ApiProperty({
    example: 'Erreur de saisie : mauvais article',
    description: 'Le motif est obligatoire (RG-11).',
  })
  @IsString()
  @Length(3, 250)
  motif!: string;
}

export class SaleListItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'A1-000042' })
  numero!: string;

  @ApiProperty({ enum: SALE_STATUSES })
  statut!: (typeof SALE_STATUSES)[number];

  @ApiProperty({ example: '2026-12-02T09:15:00.000Z' })
  occurredAt!: string;

  @ApiProperty({ example: 'Fodé' })
  vendeur!: string;

  @ApiProperty({ nullable: true, type: String })
  client!: string | null;

  @ApiProperty({ description: 'Nombre de lignes.' })
  articles!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  montantRegle!: number;

  @ApiProperty()
  resteDu!: number;

  @ApiProperty({ description: 'Déjà remboursé sur cette vente.' })
  rembourse!: number;

  @ApiProperty({ description: 'Reste à payer aujourd’hui (0 si annulée).' })
  resteActuel!: number;
}

export class SalesSummaryDto {
  @ApiProperty({ description: 'Nombre de ventes validées (hors annulées).' })
  nombre!: number;

  @ApiProperty({
    description:
      'Total des ventes validées, payées ou à crédit, hors annulées (RG-10).',
  })
  total!: number;

  @ApiProperty({ description: 'Ce qui a été encaissé sur ces ventes.' })
  encaisse!: number;

  @ApiProperty({ description: 'Ce qui reste dû sur ces ventes (à crédit).' })
  credit!: number;

  @ApiProperty({ description: 'Total des remises accordées.' })
  remises!: number;
}
