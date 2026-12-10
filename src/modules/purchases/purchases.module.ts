import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { PrismaPurchasesRepository } from './repositories/prisma-purchases.repository';
import { PAYMENTS_REPOSITORY } from './repositories/payments-repository.interface';
import { PrismaPaymentsRepository } from './repositories/prisma-payments.repository';
import { PrismaReceptionsRepository } from './repositories/prisma-receptions.repository';
import { PURCHASES_REPOSITORY } from './repositories/purchases-repository.interface';
import { RECEPTIONS_REPOSITORY } from './repositories/receptions-repository.interface';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { ReceptionsController } from './receptions.controller';
import { ReceptionsService } from './receptions.service';
import { ReceptionWriter } from './repositories/reception-writer';

/**
 * Achats (S-07), réceptions (S-08) et paiements aux fournisseurs (S-09). Stories
 * ACH-01 à ACH-06 ; règles RG-13, RG-14, RG-22, RG-23.
 * Un achat décrit ce qui est commandé ; le stock n'augmente qu'à la réception, par le
 * `StockLedger` (jamais écrit directement). Calculs prêts et testés :
 * `cost-allocation.ts` (frais répartis, coût de revient), `reception-status.ts`
 * (état de réception, quantités reçues), `purchase-plan.ts` (lignes en conditionnements).
 */
@Module({
  imports: [StockModule, SuppliersModule],
  controllers: [PurchasesController, ReceptionsController, PaymentsController],
  providers: [
    PurchasesService,
    ReceptionsService,
    PaymentsService,
    ReceptionWriter,
    { provide: PURCHASES_REPOSITORY, useClass: PrismaPurchasesRepository },
    { provide: RECEPTIONS_REPOSITORY, useClass: PrismaReceptionsRepository },
    { provide: PAYMENTS_REPOSITORY, useClass: PrismaPaymentsRepository },
  ],
  exports: [PurchasesService, ReceptionsService, PaymentsService],
})
export class PurchasesModule {}
