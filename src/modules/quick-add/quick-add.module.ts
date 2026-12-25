import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module';
import { PurchasesModule } from '../purchases/purchases.module';
import { StockModule } from '../stock/stock.module';
import { QuickAddController } from './quick-add.controller';
import { QuickAddService } from './quick-add.service';
import { PrismaQuickAddRepository } from './repositories/prisma-quick-add.repository';
import { QUICK_ADD_REPOSITORY } from './repositories/quick-add-repository.interface';

/**
 * Ajout rapide (ADR 0011) : produit + stock de départ en une étape, « Ajouter du stock »,
 * liste « À compléter ». Le stock entre par `StockLedger` (mouvement ENTREE) ; un achat avec
 * prix passe par `PurchasesService` (`ReceptionWriter`).
 */
@Module({
  imports: [ProductsModule, PurchasesModule, StockModule],
  controllers: [QuickAddController],
  providers: [
    QuickAddService,
    { provide: QUICK_ADD_REPOSITORY, useClass: PrismaQuickAddRepository },
  ],
  exports: [QuickAddService],
})
export class QuickAddModule {}
