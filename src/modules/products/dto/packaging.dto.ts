import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export const MAX_PACKAGINGS = 10;
const MAX_AMOUNT = 1_000_000_000_000;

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
  @IsString()
  @Length(1, 40)
  nom!: string;

  @ApiProperty({
    example: 24,
    description: 'Nombre d’unités de base : entier, supérieur à 1 (RG-21).',
  })
  @IsNumber()
  @Max(1_000_000)
  quantiteBase!: number;

  @ApiPropertyOptional({
    example: 55000,
    nullable: true,
    description:
      'Prix de gros du conditionnement, en GNF. Absent : le prix de l’unité de base × la quantité.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  prixVente?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description:
      'Prix minimum du conditionnement, en GNF. Absent : le minimum de l’unité de base × la quantité.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  prixMin?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description:
      'Prix indicatif GROS, en GNF. Absent ou `null` : le prix détail s’applique.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  prixGros?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF. `null` : pas de minimum gros.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  prixMinGros?: number | null;

  @ApiPropertyOptional({ example: '6009999999990', nullable: true })
  @IsOptional()
  @IsString()
  @Length(3, 64)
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
    description: 'Prix indicatif GROS, en GNF.',
  })
  prixGros!: number | null;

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
