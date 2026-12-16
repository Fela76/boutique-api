import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MovementDto } from './movement.dto';

/** Motifs d'une sortie hors vente (RG-24), les mêmes que `allowedReasons('SORTIE')`. */
export const EXIT_REASONS = [
  'PRODUIT_ENDOMMAGE',
  'DATE_DEPASSEE',
  'PRODUIT_MANQUANT',
  'CONSOMMATION_BOUTIQUE',
  'RETOUR_FOURNISSEUR',
  'AUTRE',
] as const;

/** Motifs d'une correction (RG-24), les mêmes que `allowedReasons('CORRECTION')`. */
export const CORRECTION_REASONS = [
  'PRODUIT_ENDOMMAGE',
  'DATE_DEPASSEE',
  'PRODUIT_MANQUANT',
  'ERREUR_SAISIE',
  'COMPTAGE',
  'AUTRE',
] as const;

/** Plafond de bon sens pour une quantité (un million d'unités). */
const MAX_QUANTITY = 1_000_000;

export class CreateExitDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant du mouvement créé sur l’appareil : la même sortie envoyée deux fois ne compte qu’une fois.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiProperty({
    example: 2,
    description:
      'Quantité sortie, en unité de base, positive. Entière si l’unité du produit ne se divise pas.',
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(MAX_QUANTITY)
  quantite!: number;

  @ApiProperty({ enum: EXIT_REASONS })
  @IsIn(EXIT_REASONS)
  motif!: (typeof EXIT_REASONS)[number];

  @ApiPropertyOptional({
    description: 'Obligatoire quand le motif est « Autre » (REASON_INVALID).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  precision?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Fournisseur d’un retour (facultatif, RG-23).',
  })
  @IsOptional()
  @IsUUID()
  supplierId?: string;
}

export class CreateCorrectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiProperty({
    example: 30,
    description:
      'Quantité comptée, en unité de base. L’écart avec le stock du moment est calculé par l’API.',
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(MAX_QUANTITY)
  quantiteComptee!: number;

  @ApiProperty({ enum: CORRECTION_REASONS })
  @IsIn(CORRECTION_REASONS)
  motif!: (typeof CORRECTION_REASONS)[number];

  @ApiPropertyOptional({
    description: 'Obligatoire quand le motif est « Autre » (REASON_INVALID).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  precision?: string;
}

export class CorrectionResultDto {
  @ApiProperty({
    example: -4,
    description: 'Compté − stock du moment, en unité de base.',
  })
  ecart!: number;

  @ApiProperty({
    example: -24000,
    description: 'Écart × coût de revient, GNF.',
  })
  valeurEcart!: number;

  @ApiProperty({
    type: MovementDto,
    nullable: true,
    description: 'Le mouvement créé ; absent quand le comptage égale le stock.',
  })
  mouvement!: MovementDto | null;
}
