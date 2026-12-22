import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

export class AttachDeviceDto {
  @ApiProperty({
    description:
      "Identifiant d'installation de l'application (le même qu'à la connexion).",
    minLength: 16,
    maxLength: 64,
  })
  @Matches(/^[A-Za-z0-9-]{16,64}$/)
  installationId!: string;
}
