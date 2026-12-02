import { Module } from '@nestjs/common';
import { PrismaSuppliersRepository } from './repositories/prisma-suppliers.repository';
import { SUPPLIERS_REPOSITORY } from './repositories/suppliers-repository.interface';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

/**
 * Fournisseurs (S-06). Stories FRN-01, FRN-02 ; RG-23.
 * La dette d'un fournisseur est calculée : la marchandise de ses achats moins ses
 * paiements. Les achats (S-07) et les paiements (S-09) l'alimentent.
 */
@Module({
  controllers: [SuppliersController],
  exports: [SuppliersService],
  providers: [
    SuppliersService,
    { provide: SUPPLIERS_REPOSITORY, useClass: PrismaSuppliersRepository },
  ],
})
export class SuppliersModule {}
