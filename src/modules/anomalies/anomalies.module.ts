import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module';
import { StockModule } from '../stock/stock.module';
import { AnomaliesController } from './anomalies.controller';
import { AnomaliesService } from './anomalies.service';
import { ANOMALIES_REPOSITORY } from './repositories/anomalies-repository.interface';
import { PrismaAnomaliesRepository } from './repositories/prisma-anomalies.repository';

/**
 * Ventes « à vérifier » (V-07). Story OFF-03 ; règle SYN-07.
 * Une vente qui rend le stock négatif (RG-12) laisse une anomalie ; l'admin l'accepte,
 * recompte le produit (correction de stock) ou annule la vente.
 */
@Module({
  imports: [StockModule, SalesModule],
  controllers: [AnomaliesController],
  exports: [AnomaliesService],
  providers: [
    AnomaliesService,
    { provide: ANOMALIES_REPOSITORY, useClass: PrismaAnomaliesRepository },
  ],
})
export class AnomaliesModule {}
