import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { CreateSaleDto, SaleLineInputDto } from './sale.dto';

/**
 * Une vente faite sur l'appareil, telle que `POST /sync/push` la reçoit : elle est déjà encaissée,
 * chaque ligne porte donc le prix que le client a payé. `POST /sales` n'accepte jamais ce champ.
 */
export class OfflineSaleLineDto extends SaleLineInputDto {
  @ApiPropertyOptional({
    example: 5000,
    description:
      'Prix d’une unité saisie (pièce ou carton) au moment de la vente, GNF. Absent : le prix actuel.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  prixUnitaire?: number;
}

export class OfflineSaleDto extends CreateSaleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OfflineSaleLineDto)
  declare lignes: OfflineSaleLineDto[];
}
