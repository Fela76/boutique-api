import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { SALE_STATUSES } from './sale.dto';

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
