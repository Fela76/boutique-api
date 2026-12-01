import { Module } from '@nestjs/common';
import { PrismaStockRepository } from './repositories/prisma-stock.repository';
import { STOCK_REPOSITORY } from './repositories/stock-repository.interface';
import { StockController } from './stock.controller';
import { StockLedger } from './stock-ledger';
import { StockService } from './stock.service';

/**
 * Stock (S-01). Stories STK-01, STK-09 ; règles RG-02, RG-03, RG-24, RG-25.
 * Le stock est la somme des mouvements : chaque mouvement est créé par
 * `StockLedger`, qui lit le stock sous verrou, écrit `stock_avant` /
 * `stock_apres` et met à jour `product_stock` dans la transaction de
 * l'appelant. Aucun autre module n'écrit dans `stock_movements`.
 * Les sorties, corrections et l'annulation d'un mouvement arrivent en S-02 et
 * S-03 ; `stock-rules.ts` (motifs, états, écarts, à commander) est prêt.
 */
@Module({
  controllers: [StockController],
  providers: [
    StockService,
    StockLedger,
    { provide: STOCK_REPOSITORY, useClass: PrismaStockRepository },
  ],
  exports: [StockLedger],
})
export class StockModule {}
