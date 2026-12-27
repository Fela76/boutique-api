import { ApiProperty } from '@nestjs/swagger';
import { Email, LoginPassword, OneTimeCode } from '../../../common/validation';

export class SetEmailDto {
  @ApiProperty({ example: 'patron@exemple.com' })
  @Email()
  email!: string;

  @ApiProperty({ description: 'Mot de passe actuel, exigé pour confirmer.' })
  @LoginPassword()
  motDePasse!: string;
}

export class VerifyEmailDto {
  @ApiProperty({
    example: '482913',
    description: 'Code à 6 chiffres reçu par e-mail.',
  })
  @OneTimeCode()
  code!: string;
}

export class RecoveryEmailDto {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'E-mail de récupération vérifié ; null = aucun.',
  })
  email!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Adresse en attente de vérification ; null = aucune.',
  })
  enAttente!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Fin de validité du code envoyé à l’adresse en attente.',
  })
  codeExpireLe!: string | null;
}
