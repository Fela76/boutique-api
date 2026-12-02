import { Module } from '@nestjs/common';
import { MOVEMENTS_REPOSITORY } from './repositories/movements-repository.interface';
import { PrismaMovementsRepository } from './repositories/prisma-movements.repository';
import { PrismaStockRepository } from './repositories/prisma-stock.repository';
import { STOCK_REPOSITORY } from './repositories/stock-repository.interface';
import { StockController } from './stock.controller';
import { StockMovementsController } from './stock-movements.controller';
import { StockMovementsService } from './stock-movements.service';
import { StockLedger } from './stock-ledger';
import { StockService } from './stock.service';

/**
 * Stock (S-01, S-02). Stories STK-01, STK-03, STK-07, STK-08, STK-09 ; règles RG-02, RG-03, RG-24, RG-25.
 * Le stock est la somme des mouvements : chaque mouvement est créé par
 * `StockLedger`, qui lit le stock sous verrou, écrit `stock_avant` /
 * `stock_apres` et met à jour `product_stock` dans la transaction de
 * l'appelant. Aucun autre module n'écrit dans `stock_movements`.
 * Les sorties et corrections arrivent en S-03 ; `stock-rules.ts` (motifs, états, écarts, à commander) est prêt.
 */
@Module({
  controllers: [StockController, StockMovementsController],
  providers: [
    StockService,
    StockMovementsService,
    StockLedger,
    { provide: STOCK_REPOSITORY, useClass: PrismaStockRepository },
    { provide: MOVEMENTS_REPOSITORY, useClass: PrismaMovementsRepository },
  ],
  exports: [StockLedger],
})
export class StockModule {}
