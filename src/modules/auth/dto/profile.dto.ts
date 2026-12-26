import { IsOptional, IsString, Length } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PersonName,
  Phone,
  Identifiant,
  LoginPassword,
} from '../../../common/validation';

/** Mêmes limites que le schéma zod du web (`features/settings/api/schemas.ts`). */
export const PROFILE_LIMITS = {
  nom: { min: 2, max: 80 },
  telephone: 30,
  identifiant: { min: 3, max: 64 },
} as const;

export class UpdateProfileDto {
  @ApiPropertyOptional()
  @PersonName({ optional: true })
  nom?: string;

  @ApiPropertyOptional({ description: 'Vide = aucun.' })
  @Phone({ optional: true, empty: 'allow' })
  telephone?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Photo « data:image/jpeg|png|webp;base64,… » ; null la retire (retour aux initiales).',
  })
  @IsOptional()
  @IsString()
  @Length(30, 400_000)
  photo?: string | null;
}

export class ChangeIdentifiantDto {
  @ApiProperty({ example: 'mamadou.diallo' })
  @Identifiant()
  identifiant!: string;

  @ApiProperty({ description: 'Mot de passe actuel, exigé pour confirmer.' })
  @LoginPassword()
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
