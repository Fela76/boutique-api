import { Module } from '@nestjs/common';
import { PrismaPurchasesRepository } from './repositories/prisma-purchases.repository';
import { PURCHASES_REPOSITORY } from './repositories/purchases-repository.interface';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';

/**
 * Achats (S-07 ; réceptions en S-08, paiements en S-09). Stories ACH-01, ACH-02,
 * ACH-05 ; règles RG-13, RG-14, RG-22, RG-23.
 * Un achat décrit ce qui est commandé ; le stock n'augmente qu'à la réception.
 * Déjà prêts et testés : `cost-allocation.ts` (frais répartis, coût de revient),
 * `reception-status.ts` (état de réception, quantités reçues).
 */
@Module({
  controllers: [PurchasesController],
  providers: [
    PurchasesService,
    { provide: PURCHASES_REPOSITORY, useClass: PrismaPurchasesRepository },
  ],
})
export class PurchasesModule {}
