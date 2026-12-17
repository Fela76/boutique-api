import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { CreateSaleDto, SaleLineInputDto } from './sale.dto';

/**
 * Une vente faite sur l'appareil, telle que `POST /sync/push` la reçoit : elle est déjà encaissée,
 * `prixUnitaire` est le prix que le client a payé.
 */
export class OfflineSaleLineDto extends SaleLineInputDto {}

export class OfflineSaleDto extends CreateSaleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OfflineSaleLineDto)
  declare lignes: OfflineSaleLineDto[];
}
