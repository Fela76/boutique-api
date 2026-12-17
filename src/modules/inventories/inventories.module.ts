import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { InventoriesController } from './inventories.controller';
import { InventoriesService } from './inventories.service';
import { INVENTORIES_REPOSITORY } from './repositories/inventories-repository.interface';
import { PrismaInventoriesRepository } from './repositories/prisma-inventories.repository';

/**
 * Inventaires (S-05). Story STK-06 ; règles RG-02, RG-03.
 * Une seule session EN_COURS à la fois (index unique en base). À la validation,
 * dans une transaction : figer `quantite_theorique`, calculer l'écart
 * (`stock/stock-rules.ts` → `inventoryGap`) et créer un mouvement INVENTAIRE par
 * écart non nul via le `StockLedger`, que ce module n'écrit jamais lui-même.
 */
@Module({
  imports: [StockModule],
  controllers: [InventoriesController],
  exports: [InventoriesService],
  providers: [
    InventoriesService,
    { provide: INVENTORIES_REPOSITORY, useClass: PrismaInventoriesRepository },
  ],
})
export class InventoriesModule {}
