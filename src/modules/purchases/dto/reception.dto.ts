import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** Plafond de bon sens pour un montant en GNF (mille milliards). */
const MAX_AMOUNT = 1_000_000_000_000;
/** Plafond de bon sens pour une quantité (un million d'unités). */
const MAX_QUANTITY = 1_000_000;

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
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(MAX_QUANTITY)
  quantite!: number;

  @ApiPropertyOptional({
    example: '2027-03-31',
    description: 'Date de péremption de ce qui arrive (facultatif).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  datePeremption?: string;
}

export class CreateReceptionDto {
  @ApiPropertyOptional({
    example: '2026-12-02',
    description: 'Date d’arrivée ; défaut : aujourd’hui.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;

  @ApiPropertyOptional({
    example: 14400,
    default: 0,
    description:
      'Frais de cette réception (transport, manutention), GNF, répartis sur ses lignes au prorata de leur valeur (RG-22).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  frais?: number;

  @ApiProperty({ type: ReceptionLineInputDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceptionLineInputDto)
  lignes!: ReceptionLineInputDto[];
}
