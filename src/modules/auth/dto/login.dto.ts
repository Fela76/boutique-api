import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { LoginPassword, LoginIdentifiant } from '../../../common/validation';

export class LoginDto {
  @ApiProperty({ example: '622000000', description: 'Souvent le téléphone.' })
  @LoginIdentifiant()
  identifiant!: string;

  @ApiProperty({ minLength: 6, maxLength: 128 })
  @LoginPassword()
  motDePasse!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Appareil enregistré ; obligatoire pour vendre hors ligne.',
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @ApiPropertyOptional({
    description:
      "Identifiant tiré au hasard par l'installation de l'application. L'API retrouve l'appareil qui lui correspond, ou l'enregistre (A1, A2…). Un appareil retiré par l'administrateur est refusé (DEVICE_REVOKED).",
    minLength: 16,
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9-]{16,64}$/)
  installationId?: string;
}
