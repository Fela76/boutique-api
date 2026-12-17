import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { ExpensesSummaryDto } from '../expenses/dto/expense.dto';
import {
  DashboardDto,
  DebtsQueryDto,
  DebtsReportDto,
  ReportPeriodQueryDto,
  SalesReportDto,
  StockReportDto,
  StockReportQueryDto,
  TopProductsDto,
  TopProductsQueryDto,
} from './dto/reports.dto';
import type { ExportFormat } from './export/report-document';
import {
  ReportsExportService,
  type ReportKind,
} from './reports-export.service';
import { ReportsService } from './reports.service';
import { PricesReportDto } from './dto/prices-report.dto';

const FILE_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly exporter: ReportsExportService,
  ) {}

  /** Le même rapport en PDF ou en Excel, à télécharger. */
  private async file(
    kind: ReportKind,
    user: AuthenticatedUser,
    query: ReportPeriodQueryDto,
    format: ExportFormat,
  ): Promise<StreamableFile> {
    const exported = await this.exporter.export(kind, user, query, format);
    return new StreamableFile(exported.content, {
      type: exported.type,
      disposition: `attachment; filename="${exported.filename}"`,
    });
  }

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
  @ApiProduces('application/json', ...FILE_TYPES)
  @ApiOkResponse({
    type: SalesReportDto,
    description:
      'Ventes et encaissements d’une période (RAP-02), par moyen de paiement, par vendeur et par jour. Avec `format=pdf` ou `xlsx` : le rapport en fichier, meilleures ventes comprises (RAP-05).',
  })
  @ApiBadRequestResponse({
    description: 'Dates mal écrites, période à l’envers ou format inconnu.',
  })
  sales(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportPeriodQueryDto,
  ): Promise<SalesReportDto | StreamableFile> {
    return query.format === undefined
      ? this.reports.sales(user, query)
      : this.file('ventes', user, query, query.format);
  }

  @Get('top-products')
  @RequirePermission('reports.read')
  @ApiProduces('application/json', ...FILE_TYPES)
  @ApiOkResponse({
    type: TopProductsDto,
    description:
      'Les produits les plus vendus (RAP-03). Avec `format=pdf` ou `xlsx` : en fichier.',
  })
  topProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TopProductsQueryDto,
  ): Promise<TopProductsDto | StreamableFile> {
    return query.format === undefined
      ? this.reports.topProducts(user, query)
      : this.file('meilleures-ventes', user, query, query.format);
  }

  @Get('prices')
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: PricesReportDto,
    description:
      'Prix réellement pratiqués sur la période, par produit et par vendeur, avec l’écart au prix affiché (RG-26).',
  })
  prices(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportPeriodQueryDto,
  ): Promise<PricesReportDto> {
    return this.reports.prices(user, query);
  }

  @Get('stock')
  @RequirePermission('reports.read')
  @ApiProduces('application/json', ...FILE_TYPES)
  @ApiOkResponse({
    type: StockReportDto,
    description:
      'Valeur du stock, pertes par motif sur la période, produits qui dorment. Avec `format=pdf` ou `xlsx` : en fichier.',
  })
  stock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StockReportQueryDto,
  ): Promise<StockReportDto | StreamableFile> {
    return query.format === undefined
      ? this.reports.stockReport(user, query)
      : this.file('stock', user, query, query.format);
  }

  @Get('expenses')
  @RequirePermission('reports.read')
  @ApiProduces('application/json', ...FILE_TYPES)
  @ApiOkResponse({
    type: ExpensesSummaryDto,
    description:
      'Dépenses actives de la période, totaux par catégorie (RAP-04). Avec `format=pdf` ou `xlsx` : en fichier.',
  })
  expenses(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportPeriodQueryDto,
  ): Promise<ExpensesSummaryDto | StreamableFile> {
    return query.format === undefined
      ? this.reports.expensesReport(user, query)
      : this.file('depenses', user, query, query.format);
  }

  @Get('debts')
  @RequirePermission('reports.read')
  @ApiProduces('application/json', ...FILE_TYPES)
  @ApiOkResponse({
    type: DebtsReportDto,
    description:
      'Total dû par les clients et les 20 plus gros débiteurs (RAP-04). Avec `format=pdf` ou `xlsx` : en fichier.',
  })
  debts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: DebtsQueryDto,
  ): Promise<DebtsReportDto | StreamableFile> {
    return query.format === undefined
      ? this.reports.debts(user)
      : this.file('dettes', user, {}, query.format);
  }
}
