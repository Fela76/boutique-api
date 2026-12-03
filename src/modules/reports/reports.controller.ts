import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { ExpensesSummaryDto } from '../expenses/dto/expense.dto';
import {
  DashboardDto,
  DebtsReportDto,
  ReportPeriodQueryDto,
  SalesReportDto,
  StockReportDto,
  StockReportQueryDto,
  TopProductsDto,
  TopProductsQueryDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: DashboardDto,
    description:
      'L’essentiel du jour (RAP-01) : ventes, encaissé (RG-09), bénéfice estimé, dépenses, à surveiller, dernières ventes. Admin seulement.',
  })
  dashboard(@CurrentUser() user: AuthenticatedUser): Promise<DashboardDto> {
    return this.reports.dashboard(user);
  }

  @Get('sales')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: SalesReportDto,
    description:
      'Ventes et encaissements d’une période (RAP-02), par moyen de paiement, par vendeur et par jour.',
  })
  @ApiBadRequestResponse({
    description: 'Dates mal écrites ou période à l’envers.',
  })
  sales(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportPeriodQueryDto,
  ): Promise<SalesReportDto> {
    return this.reports.sales(user, query);
  }

  @Get('top-products')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: TopProductsDto,
    description: 'Les produits les plus vendus (RAP-03).',
  })
  topProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TopProductsQueryDto,
  ): Promise<TopProductsDto> {
    return this.reports.topProducts(user, query);
  }

  @Get('stock')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: StockReportDto,
    description:
      'Valeur du stock, pertes par motif sur la période, produits qui dorment.',
  })
  stock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StockReportQueryDto,
  ): Promise<StockReportDto> {
    return this.reports.stockReport(user, query);
  }

  @Get('expenses')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: ExpensesSummaryDto,
    description:
      'Dépenses actives de la période, totaux par catégorie (RAP-04).',
  })
  expenses(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportPeriodQueryDto,
  ): Promise<ExpensesSummaryDto> {
    return this.reports.expensesReport(user, query);
  }

  @Get('debts')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: DebtsReportDto,
    description:
      'Total dû par les clients et les 20 plus gros débiteurs (RAP-04).',
  })
  debts(@CurrentUser() user: AuthenticatedUser): Promise<DebtsReportDto> {
    return this.reports.debts(user);
  }
}
