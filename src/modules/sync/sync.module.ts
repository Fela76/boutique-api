import { Module } from '@nestjs/common';
import { AnomaliesModule } from '../anomalies/anomalies.module';
import { BoutiqueModule } from '../boutique/boutique.module';
import { CategoriesModule } from '../categories/categories.module';
import { InventoriesModule } from '../inventories/inventories.module';
import { SyncAdminHandlers } from './sync-admin-handlers';
import { SyncQuickAddHandlers } from './sync-quick-add-handlers';
import { CustomersModule } from '../customers/customers.module';
import { ProductsModule } from '../products/products.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { UnitsModule } from '../units/units.module';
import { SyncCatalogHandlers } from './sync-catalog-handlers';
import { ExpensesModule } from '../expenses/expenses.module';
import { PurchasesModule } from '../purchases/purchases.module';
import { QuickAddModule } from '../quick-add/quick-add.module';
import { SalesModule } from '../sales/sales.module';
import { StockModule } from '../stock/stock.module';
import { PrismaSyncRepository } from './repositories/prisma-sync.repository';
import { PrismaSyncPullRepository } from './repositories/prisma-sync-pull.repository';
import { SYNC_PULL_REPOSITORY } from './repositories/sync-pull-repository.interface';
import { SYNC_REPOSITORY } from './repositories/sync-repository.interface';
import { SyncController } from './sync.controller';
import { SyncHandlers } from './sync-handlers';
import { SyncPullService } from './sync-pull.service';
import { SyncService } from './sync.service';

/**
 * Synchronisation (O-01). Règles SYN-01 à SYN-15 ; ADR 0005.
 * `POST /sync/push` : chaque opération est réservée par son `op_id` dans `sync_operations`
 * (idempotence), puis appliquée par le même service que la route HTTP équivalente.
 * `GET /sync/pull` (O-02) : les lignes dont `change_seq` dépasse le curseur de l'appareil.
 */
@Module({
  imports: [
    AnomaliesModule,
    BoutiqueModule,
    InventoriesModule,
    CategoriesModule,
    ProductsModule,
    SuppliersModule,
    UnitsModule,
    CustomersModule,
    ExpensesModule,
    PurchasesModule,
    QuickAddModule,
    SalesModule,
    StockModule,
  ],
  controllers: [SyncController],
  providers: [
    SyncService,
    SyncPullService,
    SyncHandlers,
    SyncCatalogHandlers,
    SyncAdminHandlers,
    SyncQuickAddHandlers,
    { provide: SYNC_REPOSITORY, useClass: PrismaSyncRepository },
    { provide: SYNC_PULL_REPOSITORY, useClass: PrismaSyncPullRepository },
  ],
})
export class SyncModule {}
