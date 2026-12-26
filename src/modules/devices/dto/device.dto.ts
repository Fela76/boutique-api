import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CommercialName } from '../../../common/validation';

export class CreateDeviceDto {
  @ApiProperty({ example: 'Tablette du comptoir' })
  @CommercialName({ max: 60 })
  nom!: string;
}

export class UpdateDeviceDto {
  @ApiPropertyOptional()
  @CommercialName({ optional: true, max: 60 })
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
