import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  ValidateNested,
} from 'class-validator';
import {
  UnitName,
  Gnf,
  Barcode,
  MAX_QUANTITY,
} from '../../../common/validation';

export const MAX_PACKAGINGS = 10;
export class PackagingInputDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant d’un conditionnement existant : il est mis à jour, ou renommé. Sans identifiant, le nom sert à retrouver un conditionnement existant, sinon il est créé.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil pour un conditionnement nouveau : des ventes faites sans Internet peuvent déjà le citer.',
  })
  @IsOptional()
  @IsUUID()
  nouvelId?: string;

  @ApiProperty({
    example: 'Carton',
    description:
      'Unique pour ce produit, sans tenir compte de la casse ni des accents.',
  })
  @UnitName()
  nom!: string;

  @ApiProperty({
    example: 24,
    description: 'Nombre d’unités de base : entier, supérieur à 1 (RG-21).',
  })
  // Le contrôle métier (entier supérieur à 1, RG-21) est dans le service : il répond `PACKAGING_INVALID_QUANTITY`.
  @IsNumber()
  @Max(MAX_QUANTITY)
  quantiteBase!: number;

  @ApiPropertyOptional({
    example: 55000,
    nullable: true,
    description:
      'Prix de gros du conditionnement, en GNF. Absent : le prix de l’unité de base × la quantité.',
  })
  @Gnf({ min: 0, optional: true })
  prixVente?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description:
      'Prix minimum du conditionnement, en GNF. Absent : le minimum de l’unité de base × la quantité.',
  })
  @Gnf({ min: 0, optional: true })
  prixMin?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF. `null` : pas de minimum gros.',
  })
  @Gnf({ min: 0, optional: true })
  prixMinGros?: number | null;

  @ApiPropertyOptional({ example: '6009999999990', nullable: true })
  @Barcode({ optional: true })
  codeBarres?: string | null;
}

export class ReplacePackagingsDto {
  @ApiProperty({
    type: PackagingInputDto,
    isArray: true,
    description: `La liste complète. Un conditionnement absent de la liste est désactivé, pas supprimé. ${MAX_PACKAGINGS} au plus.`,
  })
  @IsArray()
  @ArrayMaxSize(MAX_PACKAGINGS)
  @ValidateNested({ each: true })
  @Type(() => PackagingInputDto)
  conditionnements!: PackagingInputDto[];
}

export class PackagingResponseDto {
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

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum, en GNF.',
  })
  prixMin!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF.',
  })
  prixMinGros!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    example: 24167,
    description:
      'Prix par unité de base qui en découle (« soit 24 167 / pièce »), arrondi au franc.',
  })
  prixParUnite!: number | null;

  @ApiProperty({ nullable: true, type: String })
  codeBarres!: string | null;
}
