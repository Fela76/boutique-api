import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { LABELS_PER_PAGE, MAX_COPIES } from '../labels/label-layout';

export class LabelsQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_COPIES,
    default: LABELS_PER_PAGE,
    description:
      'Nombre d’étiquettes à imprimer. Par défaut une page entière de 24 (3 colonnes × 8 lignes).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_COPIES)
  copies: number = LABELS_PER_PAGE;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Étiquette d’un conditionnement (carton…) : son nom, son prix de gros et son propre code-barres.',
  })
  @IsOptional()
  @IsUUID()
  packagingId?: string;
}
