import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, ValidateIf } from 'class-validator';

/** Mêmes limites que le schéma zod du web (`features/settings/api/schemas.ts`). */
export const PROFILE_LIMITS = {
  nom: { min: 2, max: 80 },
  telephone: 30,
  identifiant: { min: 3, max: 64 },
} as const;

export class UpdateProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(PROFILE_LIMITS.nom.min, PROFILE_LIMITS.nom.max)
  nom?: string;

  @ApiPropertyOptional({ description: 'Vide = aucun.' })
  @IsOptional()
  @IsString()
  @Length(0, PROFILE_LIMITS.telephone)
  telephone?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Photo « data:image/jpeg|png|webp;base64,… » ; null la retire (retour aux initiales).',
  })
  @IsOptional()
  @ValidateIf((_o, value: unknown) => value !== null)
  @IsString()
  @Length(30, 400_000)
  photo?: string | null;
}

export class ChangeIdentifiantDto {
  @ApiProperty({ example: 'mamadou.diallo' })
  @IsString()
  @Length(PROFILE_LIMITS.identifiant.min, PROFILE_LIMITS.identifiant.max)
  identifiant!: string;

  @ApiProperty({ description: 'Mot de passe actuel, exigé pour confirmer.' })
  @IsString()
  @Length(6, 128)
  motDePasse!: string;
}

export class MySessionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Nom de l’appareil enregistré ; null = navigateur.',
  })
  appareil!: string | null;

  @ApiProperty()
  dernierUsageAt!: string;

  @ApiProperty()
  creeeLe!: string;

  @ApiProperty({ description: 'Vrai pour l’appareil qui fait cette demande.' })
  courant!: boolean;
}
