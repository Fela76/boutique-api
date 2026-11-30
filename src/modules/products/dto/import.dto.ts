import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class ImportQueryDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Vérifier le fichier sans rien enregistrer : renvoie le même rapport, avec `importes` à 0.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  simulation: boolean = false;
}

export class ImportErrorDto {
  @ApiProperty({
    example: 7,
    description:
      'Numéro de ligne dans le fichier (les titres sont la ligne 1).',
  })
  ligne!: number;

  @ApiProperty({ nullable: true, type: String, example: 'Savon Lux' })
  produit!: string | null;

  @ApiProperty({ example: 'Unité « planche » inconnue.' })
  message!: string;
}

export class ImportReportDto {
  @ApiProperty({ description: 'Vrai : rien n’a été enregistré.' })
  simulation!: boolean;

  @ApiProperty({ description: 'Nombre de lignes de données dans le fichier.' })
  lignes!: number;

  @ApiProperty({
    description:
      'Lignes sans erreur : celles qui sont (ou seraient) importées.',
  })
  valides!: number;

  @ApiProperty({ description: 'Produits réellement créés (0 en simulation).' })
  importes!: number;

  @ApiProperty({
    type: ImportErrorDto,
    isArray: true,
    description:
      'Les lignes refusées, avec la raison. Elles n’empêchent pas les autres.',
  })
  erreurs!: ImportErrorDto[];
}
