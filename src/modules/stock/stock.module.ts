import { Module } from '@nestjs/common';
import { MOVEMENTS_REPOSITORY } from './repositories/movements-repository.interface';
import { OPERATIONS_REPOSITORY } from './repositories/operations-repository.interface';
import { PrismaMovementsRepository } from './repositories/prisma-movements.repository';
import { PrismaOperationsRepository } from './repositories/prisma-operations.repository';
import { PrismaReorderRepository } from './repositories/prisma-reorder.repository';
import { PrismaStockRepository } from './repositories/prisma-stock.repository';
import { REORDER_REPOSITORY } from './repositories/reorder-repository.interface';
import { STOCK_REPOSITORY } from './repositories/stock-repository.interface';
import { StockController } from './stock.controller';
import { StockMovementsController } from './stock-movements.controller';
import { StockMovementsService } from './stock-movements.service';
import { StockReorderController } from './stock-reorder.controller';
import { StockReorderService } from './stock-reorder.service';
import { StockOperationsController } from './stock-operations.controller';
import { StockOperationsService } from './stock-operations.service';
import { StockLedger } from './stock-ledger';
import { StockService } from './stock.service';

/**
 * Stock (S-01 à S-04). Stories STK-01 à STK-05, STK-07 à STK-09 ; règles RG-02, RG-03, RG-24, RG-25.
 * Le stock est la somme des mouvements : chaque mouvement est créé par
 * `StockLedger`, qui lit le stock sous verrou, écrit `stock_avant` /
 * `stock_apres` et met à jour `product_stock` dans la transaction de
 * l'appelant. Aucun autre module n'écrit dans `stock_movements`.
 * Sorties hors vente et corrections (S-03) passent par `StockOperationsService` ;
 * `stock-rules.ts` (motifs, états, écarts, à commander) est prêt.
 */
@Module({
  controllers: [
    StockController,
    StockMovementsController,
    StockOperationsController,
    StockReorderController,
  ],
  providers: [
    StockService,
    StockMovementsService,
    StockOperationsService,
    StockReorderService,
    StockLedger,
    { provide: STOCK_REPOSITORY, useClass: PrismaStockRepository },
    { provide: MOVEMENTS_REPOSITORY, useClass: PrismaMovementsRepository },
    { provide: OPERATIONS_REPOSITORY, useClass: PrismaOperationsRepository },
    { provide: REORDER_REPOSITORY, useClass: PrismaReorderRepository },
  ],
  exports: [
    StockLedger,
    StockMovementsService,
    StockOperationsService,
    StockService,
  ],
})
export class StockModule {}
