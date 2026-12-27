import { ApiProperty } from '@nestjs/swagger';
import {
  NewPassword,
  RecoveryLookup,
  ResetToken,
} from '../../../common/validation';

export class ForgotPasswordDto {
  @ApiProperty({
    example: '622000111',
    description: 'Identifiant ou e-mail de récupération.',
  })
  @RecoveryLookup()
  identifiant!: string;
}

export class ForgotPasswordResponseDto {
  @ApiProperty({
    example:
      'Si un compte correspond, un e-mail vient d’être envoyé. Pensez à regarder dans les spams.',
  })
  message!: string;
}

export class ResetLinkDto {
  @ApiProperty({ description: 'Jeton lu dans le lien reçu par e-mail.' })
  @ResetToken()
  jeton!: string;
}

export class ResetPasswordDto extends ResetLinkDto {
  @ApiProperty({ minLength: 8, maxLength: 128 })
  @NewPassword()
  nouveauMotDePasse!: string;
}
