import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { CommercialName } from '../../../common/validation';

export class CreateCategoryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil. Renvoyer la même création ne crée rien de plus.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({
    example: 'Boissons',
    description:
      'Nom affiché. Unique dans la boutique, sans tenir compte de la casse ni des accents.',
  })
  @CommercialName({ max: 60 })
  nom!: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Boissons', description: 'Nouveau nom.' })
  @CommercialName({ optional: true, max: 60 })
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
