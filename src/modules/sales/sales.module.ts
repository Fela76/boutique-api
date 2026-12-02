import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { PrismaSalesRepository } from './repositories/prisma-sales.repository';
import { SALES_REPOSITORY } from './repositories/sales-repository.interface';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

/**
 * Ventes (V-01). Stories VTE-01 à VTE-11, HIS-01 à HIS-03 ; règles RG-04 à RG-12, RG-21.
 * Une ligne peut être vendue au conditionnement : `packaging.ts` convertit.
 * Le service de vente est appelé à la fois par `POST /sales` et, plus tard, par la
 * synchronisation : une seule implémentation. Il ne touche au stock que par le
 * `StockLedger`. Calculs prêts et testés : `sale-totals.ts`, `sale-plan.ts`.
 */
@Module({
  imports: [StockModule],
  controllers: [SalesController],
  providers: [
    SalesService,
    { provide: SALES_REPOSITORY, useClass: PrismaSalesRepository },
  ],
})
export class SalesModule {}
