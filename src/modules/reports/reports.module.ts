import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { StockModule } from '../stock/stock.module';
import { PrismaReportsRepository } from './repositories/prisma-reports.repository';
import { REPORTS_REPOSITORY } from './repositories/reports-repository.interface';
import { ReportsController } from './reports.controller';
import { ReportsExportService } from './reports-export.service';
import { ReportsService } from './reports.service';

/**
 * Tableau de bord et rapports (D-02). Stories RAP-01 à RAP-04 ; RG-09, RG-10.
 * Les exports PDF et Excel arrivent en D-03. Les chiffres du stock, des dépenses et des dettes
 * viennent de leurs modules : une seule règle de calcul pour chacun.
 */
@Module({
  imports: [StockModule, ExpensesModule, CustomersModule],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ReportsExportService,
    { provide: REPORTS_REPOSITORY, useClass: PrismaReportsRepository },
  ],
})
export class ReportsModule {}
