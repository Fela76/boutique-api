import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { PrismaPurchasesRepository } from './repositories/prisma-purchases.repository';
import { PrismaReceptionsRepository } from './repositories/prisma-receptions.repository';
import { PURCHASES_REPOSITORY } from './repositories/purchases-repository.interface';
import { RECEPTIONS_REPOSITORY } from './repositories/receptions-repository.interface';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { ReceptionsController } from './receptions.controller';
import { ReceptionsService } from './receptions.service';

/**
 * Achats (S-07) et réceptions (S-08) ; les paiements arrivent en S-09. Stories
 * ACH-01 à ACH-03, ACH-05, ACH-06 ; règles RG-13, RG-14, RG-22, RG-23.
 * Un achat décrit ce qui est commandé ; le stock n'augmente qu'à la réception, par le
 * `StockLedger` (jamais écrit directement). Calculs prêts et testés :
 * `cost-allocation.ts` (frais répartis, coût de revient), `reception-status.ts`
 * (état de réception, quantités reçues), `purchase-plan.ts` (lignes en conditionnements).
 */
@Module({
  imports: [StockModule],
  controllers: [PurchasesController, ReceptionsController],
  providers: [
    PurchasesService,
    ReceptionsService,
    { provide: PURCHASES_REPOSITORY, useClass: PrismaPurchasesRepository },
    { provide: RECEPTIONS_REPOSITORY, useClass: PrismaReceptionsRepository },
  ],
})
export class PurchasesModule {}
