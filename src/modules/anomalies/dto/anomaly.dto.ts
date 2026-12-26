import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LongText } from '../../../common/validation';

export const ANOMALY_TYPES = [
  'STOCK_NEGATIF',
  'PRIX_DIFFERENT',
  'PRODUIT_DESACTIVE',
  'DETTE_NEGATIVE',
  'CODE_BARRES_EN_DOUBLE',
  'MODIFICATION_CONCURRENTE',
  'TELEPHONE_EN_DOUBLE',
  'HORLOGE_DECALEE',
] as const;
export type AnomalyTypeValue = (typeof ANOMALY_TYPES)[number];

export const ANOMALY_ACTIONS = [
  'ACCEPTER',
  'CORRIGER_STOCK',
  'ANNULER_VENTE',
] as const;
export type AnomalyAction = (typeof ANOMALY_ACTIONS)[number];

/** Plafond de bon sens pour une quantité comptée (unité de base). */
const MAX_QUANTITY = 1_000_000;

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class ListAnomaliesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'true : déjà traitées ; false : à vérifier. Absent : toutes.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  resolu?: boolean;

  @ApiPropertyOptional({ enum: ANOMALY_TYPES })
  @IsOptional()
  @IsIn(ANOMALY_TYPES)
  type?: AnomalyTypeValue;
}

export class ResolveAnomalyDto {
  @ApiProperty({
    enum: ANOMALY_ACTIONS,
    description:
      'ACCEPTER : marquer comme vérifié. CORRIGER_STOCK : compter un produit de la vente puis marquer vérifié. ANNULER_VENTE : annuler la vente concernée.',
  })
  @IsIn(ANOMALY_ACTIONS)
  action!: AnomalyAction;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'CORRIGER_STOCK : le produit de la vente à recompter.',
  })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({
    example: 12,
    description:
      'CORRIGER_STOCK : la quantité réellement comptée, unité de base.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(MAX_QUANTITY)
  quantiteComptee?: number;

  @ApiPropertyOptional({
    description:
      'ANNULER_VENTE : le motif de l’annulation (par défaut un motif standard).',
  })
  @LongText({ optional: true, empty: 'null', max: 200 })
  note?: string;
}

export class AnomalySaleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'A1-000042' })
  numero!: string;

  @ApiProperty({ enum: ['VALIDEE', 'ANNULEE'] })
  statut!: 'VALIDEE' | 'ANNULEE';

  @ApiProperty()
  total!: number;

  @ApiProperty({ example: 'Fodé' })
  vendeur!: string;

  @ApiProperty({ nullable: true, type: String })
  client!: string | null;

  @ApiProperty({ example: '2026-12-02T09:15:00.000Z' })
  occurredAt!: string;
}

export class AnomalyProductDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({
    description: 'Stock actuel, unité de base (peut être négatif).',
  })
  stock!: number;
}

export class AnomalyDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ANOMALY_TYPES })
  type!: AnomalyTypeValue;

  @ApiProperty({ description: 'La raison, en français.' })
  message!: string;

  @ApiProperty({ example: 'sale' })
  entityType!: string;

  @ApiProperty({ format: 'uuid' })
  entityId!: string;

  @ApiProperty()
  resolu!: boolean;

  @ApiProperty({ nullable: true, type: String })
  resoluLe!: string | null;

  @ApiProperty({ example: '2026-12-02T09:15:00.000Z' })
  createdAt!: string;

  @ApiProperty({
    type: AnomalySaleDto,
    nullable: true,
    description: 'La vente concernée, quand l’anomalie en est une.',
  })
  vente!: AnomalySaleDto | null;

  @ApiProperty({
    type: AnomalyProductDto,
    isArray: true,
    description:
      'Les produits de la vente avec leur stock actuel (pour recompter).',
  })
  produits!: AnomalyProductDto[];
}

export class AnomaliesSummaryDto {
  @ApiProperty({ description: 'Nombre d’anomalies à vérifier.' })
  aVerifier!: number;
}
