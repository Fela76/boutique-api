import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({
    example: 'Boissons',
    description:
      'Nom affiché. Unique dans la boutique, sans tenir compte de la casse ni des accents.',
  })
  @IsString()
  @Length(1, 60)
  nom!: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Boissons', description: 'Nouveau nom.' })
  @IsOptional()
  @IsString()
  @Length(1, 60)
  nom?: string;

  @ApiPropertyOptional({
    description:
      'Désactiver retire la catégorie des nouveaux produits ; ses produits la gardent. Une catégorie ne se supprime jamais.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class CategoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Boissons' })
  nom!: string;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty({
    description: 'Nombre de produits de cette catégorie, actifs ou non.',
  })
  produits!: number;
}
