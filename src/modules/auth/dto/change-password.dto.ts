import { ApiProperty } from '@nestjs/swagger';
import { NewPassword, LoginPassword } from '../../../common/validation';

export class ChangePasswordDto {
  @ApiProperty()
  @LoginPassword()
  motDePasseActuel!: string;

  @ApiProperty({ minLength: 6, maxLength: 128 })
  @NewPassword()
  nouveauMotDePasse!: string;
}
