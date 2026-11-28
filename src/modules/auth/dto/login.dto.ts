import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: '622000000', description: 'Souvent le téléphone.' })
  @IsString()
  @Length(3, 64)
  identifiant!: string;

  @ApiProperty({ minLength: 6, maxLength: 128 })
  @IsString()
  @Length(6, 128)
  motDePasse!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Appareil enregistré ; obligatoire pour vendre hors ligne.',
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}
