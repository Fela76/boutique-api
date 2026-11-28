import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CreateDeviceDto {
  @ApiProperty({ example: 'Tablette du comptoir' })
  @IsString()
  @Length(2, 60)
  nom!: string;
}

export class UpdateDeviceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 60)
  nom?: string;

  @ApiPropertyOptional({
    description: 'Un appareil désactivé ne vend plus hors ligne.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class DeviceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'A1', description: 'Préfixe des numéros de reçu.' })
  code!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty({ nullable: true, type: String })
  dernierSyncAt!: string | null;
}
