import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

export class CreateUnitDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil. Renvoyer la même création ne crée rien de plus.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({
    example: 'planche',
    description:
      'Nom affiché. Unique dans la boutique, sans tenir compte de la casse ni des accents.',
  })
  @IsString()
  @Length(1, 40)
  nom!: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Accepte une quantité décimale (2,5 kg). Ne peut plus changer après la création.',
  })
  @IsOptional()
  @IsBoolean()
  decimale = false;
}

export class UpdateUnitDto {
  @ApiPropertyOptional({ example: 'planche', description: 'Nouveau nom.' })
  @IsOptional()
  @IsString()
  @Length(1, 40)
  nom?: string;

  @ApiPropertyOptional({
    description:
      'Désactiver retire l’unité des nouveaux produits ; les produits existants la gardent.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class UnitResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    example: 'PIECE',
    description: 'Identifiant stable, jamais modifié.',
  })
  code!: string;

  @ApiProperty({ example: 'pièce' })
  nom!: string;

  @ApiProperty({ description: 'Accepte une quantité décimale (kg, litre…).' })
  decimale!: boolean;

  @ApiProperty()
  actif!: boolean;
}
