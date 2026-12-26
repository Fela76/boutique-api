import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import {
  Gnf,
  Quantity,
  BusinessDate,
  ExpiryDate,
} from '../../../common/validation';

export class ReceptionLineInputDto {
  @ApiProperty({
    format: 'uuid',
    description: 'La ligne de l’achat qui arrive.',
  })
  @IsUUID()
  purchaseItemId!: string;

  @ApiProperty({
    example: 144,
    description:
      'Quantité reçue maintenant, en unité de base : jamais plus que ce qui reste à recevoir (RG-14).',
  })
  @Quantity()
  quantite!: number;

  @ApiPropertyOptional({
    example: '2027-03-31',
    description: 'Date de péremption de ce qui arrive (facultatif).',
  })
  @ExpiryDate({ optional: true, allowTime: true })
  datePeremption?: string;
}

export class CreateReceptionDto {
  @ApiPropertyOptional({
    example: '2026-12-02',
    description: 'Date d’arrivée ; défaut : aujourd’hui.',
  })
  @BusinessDate({ optional: true, allowTime: true })
  date?: string;

  @ApiPropertyOptional({
    example: 14400,
    default: 0,
    description:
      'Frais de cette réception (transport, manutention), GNF, répartis sur ses lignes au prorata de leur valeur (RG-22).',
  })
  @Gnf({ min: 0, optional: true })
  frais?: number;

  @ApiProperty({ type: ReceptionLineInputDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceptionLineInputDto)
  lignes!: ReceptionLineInputDto[];
}
