import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  ShortText,
  FilterDate,
  PeriodEnd,
  SearchText,
} from '../../../common/validation';

export const MOVEMENT_TYPES = [
  'VENTE',
  'ANNULATION_VENTE',
  'RECEPTION',
  'ENTREE',
  'SORTIE',
  'CORRECTION',
  'INVENTAIRE',
  'ANNULATION_MOUVEMENT',
] as const;

export const STOCK_REASONS = [
  'PRODUIT_ENDOMMAGE',
  'DATE_DEPASSEE',
  'PRODUIT_MANQUANT',
  'CONSOMMATION_BOUTIQUE',
  'RETOUR_FOURNISSEUR',
  'ERREUR_SAISIE',
  'COMPTAGE',
  'AUTRE',
  'STOCK_DE_DEPART',
  'ARRIVAGE',
] as const;

export class ListMovementsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({ enum: MOVEMENT_TYPES })
  @IsOptional()
  @IsIn(MOVEMENT_TYPES)
  type?: (typeof MOVEMENT_TYPES)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Début de période (ISO 8601), inclus.' })
  @FilterDate({ optional: true, allowTime: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Fin de période (ISO 8601), incluse.' })
  @PeriodEnd('from')
  @FilterDate({ optional: true, allowTime: true })
  to?: string;

  @ApiPropertyOptional({ description: 'Nom du produit.' })
  @SearchText()
  search?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'desc';
}

export class ReverseMovementDto {
  @ApiProperty({
    example: 'Erreur de saisie',
    description: 'Motif de l’annulation, obligatoire (RG-25).',
  })
  @ShortText()
  motif!: string;
}

export class MovementProductDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ example: 'pièce' })
  unite!: string;

  @ApiProperty()
  decimale!: boolean;
}

export class MovementPersonDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;
}

export class MovementDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: MOVEMENT_TYPES })
  type!: (typeof MOVEMENT_TYPES)[number];

  @ApiProperty({
    example: -3,
    description: 'Signée, en unité de base : négative pour une sortie.',
  })
  quantite!: number;

  @ApiProperty()
  stockAvant!: number;

  @ApiProperty()
  stockApres!: number;

  @ApiProperty({ description: 'Coût de revient unitaire du moment, GNF.' })
  coutUnitaire!: number;

  @ApiProperty({
    description: 'Quantité × coût de revient, GNF (signée comme la quantité).',
  })
  valeur!: number;

  @ApiProperty({ enum: STOCK_REASONS, nullable: true, type: String })
  motif!: (typeof STOCK_REASONS)[number] | null;

  @ApiProperty({ nullable: true, type: String })
  precision!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'sale',
    description: 'Type de l’opération liée (vente, achat, inventaire…).',
  })
  refType!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  refId!: string | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Mouvement d’origine, pour un mouvement inverse.',
  })
  annuleMouvementId!: string | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Mouvement inverse qui annule celui-ci, s’il existe.',
  })
  annuleParId!: string | null;

  @ApiProperty({
    description:
      'Peut être annulé : sortie, correction ou réception, pas encore annulé.',
  })
  annulable!: boolean;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  fournisseurId!: string | null;

  @ApiProperty({ type: MovementProductDto })
  produit!: MovementProductDto;

  @ApiProperty({ type: MovementPersonDto })
  utilisateur!: MovementPersonDto;

  @ApiProperty({ type: MovementPersonDto, nullable: true })
  appareil!: MovementPersonDto | null;

  @ApiProperty({ example: '2026-12-01T10:15:00.000Z' })
  occurredAt!: string;
}
