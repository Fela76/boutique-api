import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn } from 'class-validator';
import { SupplierDto } from '../../suppliers/dto/supplier.dto';
import { PAYMENT_METHODS } from './purchase.dto';
import { Gnf } from '../../../common/validation';

export class CreatePaymentDto {
  @ApiProperty({
    example: 500000,
    description: 'Montant payé, GNF : au plus le reste dû (ACH-04).',
  })
  @Gnf()
  montant!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  moyen!: (typeof PAYMENT_METHODS)[number];
}

export class PaymentShareDto {
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  purchaseId!: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'ACH-0012' })
  numero!: string | null;

  @ApiProperty({ description: 'Part du paiement affectée à cet achat, GNF.' })
  montant!: number;
}

export class SupplierPaymentResultDto {
  @ApiProperty({
    type: SupplierDto,
    description: 'Le fournisseur, avec sa dette à jour.',
  })
  @Type(() => SupplierDto)
  fournisseur!: SupplierDto;

  @ApiProperty({
    type: PaymentShareDto,
    isArray: true,
    description:
      'Comment le paiement a été réparti : d’abord les achats les plus anciens.',
  })
  repartition!: PaymentShareDto[];
}
