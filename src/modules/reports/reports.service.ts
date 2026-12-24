import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import { CustomersService } from '../customers/customers.service';
import type {
  ListExpensesQueryDto,
  ExpensesSummaryDto,
} from '../expenses/dto/expense.dto';
import { ExpensesService } from '../expenses/expenses.service';
import { StockService } from '../stock/stock.service';
import type {
  DashboardDto,
  DebtsReportDto,
  ReportPeriodQueryDto,
  SalesReportDto,
  StockReportDto,
  StockReportQueryDto,
  TopProductsDto,
  TopProductsQueryDto,
} from './dto/reports.dto';
import {
  REPORTS_REPOSITORY,
  type IReportsRepository,
  type Range,
  type TarifRow,
} from './repositories/reports-repository.interface';
import type { PricesReportDto } from './dto/prices-report.dto';

const DAY_MS = 86_400_000;
const day = (date: Date): string => date.toISOString().slice(0, 10);

/** Part des ventes (0 à 100) dont le coût est connu ; 100 quand il n'y a rien à exclure. */
function costKnownPercent(figures: {
  lignesTotal?: bigint | undefined;
  lignesCoutConnu?: bigint | undefined;
}): number {
  const total = figures.lignesTotal ?? 0n;
  if (total <= 0n || figures.lignesCoutConnu === undefined) return 100;
  return Math.round(Number((figures.lignesCoutConnu * 1000n) / total) / 10);
}

/**
 * La période demandée en jours entiers (UTC = heure de Conakry). Sans dates : ce mois, du 1er
 * à aujourd'hui. Une période à l'envers est refusée.
 */
export function resolvePeriod(
  query: ReportPeriodQueryDto,
  now: Date,
): { from: string; to: string; range: Range } {
  const to = query.to ?? day(now);
  const from =
    query.from ??
    day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  if (from > to) {
    throw new BadRequestException('La date de début est après la date de fin.');
  }
  return {
    from,
    to,
    range: {
      from: new Date(`${from}T00:00:00.000Z`),
      to: new Date(`${to}T23:59:59.999Z`),
    },
  };
}

/**
 * Tableau de bord et rapports (RAP-01 à RAP-04). Les chiffres suivent les règles du PRD : le
 * total des ventes exclut les annulées (RG-10), l'encaissé ajoute les remboursements de dettes
 * (RG-09), la marge se calcule au coût de revient du moment (RG-05, RG-06).
 */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(REPORTS_REPOSITORY) private readonly repository: IReportsRepository,
    private readonly stock: StockService,
    private readonly expenses: ExpensesService,
    private readonly customers: CustomersService,
  ) {}

  async dashboard(
    current: AuthenticatedUser,
    now: Date = new Date(),
  ): Promise<DashboardDto> {
    const today = day(now);
    const dayRange: Range = {
      from: new Date(`${today}T00:00:00.000Z`),
      to: new Date(`${today}T23:59:59.999Z`),
    };
    const b = current.boutiqueId;
    const [figures, repayments, depenses, stock, anomalies, recent] =
      await Promise.all([
        this.repository.salesFigures(b, dayRange),
        this.repository.repayments(b, dayRange),
        this.repository.expensesTotal(b, today, today),
        this.stock.summary(current, now),
        this.repository.openAnomalies(b),
        this.repository.recentSales(b, 5),
      ]);
    return {
      date: today,
      ventes: {
        nombre: figures.nombre,
        total: Number(figures.total),
        credit: Number(figures.credit),
      },
      encaisse: Number(figures.regle + repayments),
      remboursements: Number(repayments),
      beneficeEstime: Number(figures.margeLignes - figures.remises),
      beneficeSurPct: costKnownPercent(figures),
      depenses: Number(depenses),
      aSurveiller: {
        stockFaible: stock.etats.faible,
        epuises: stock.etats.epuise + stock.etats.negatif,
        bientotPerimes: stock.bientotPerimes,
        ventesAVerifier: anomalies,
      },
      dernieresVentes: recent.map((sale) => ({
        id: sale.id,
        numero: sale.numero,
        statut: sale.statut,
        total: Number(sale.total),
        occurredAt: sale.occurredAt.toISOString(),
        clientNom: sale.clientNom,
        moyen: sale.moyen,
      })),
    };
  }

  async sales(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto,
    now: Date = new Date(),
  ): Promise<SalesReportDto> {
    const { from, to, range } = resolvePeriod(query, now);
    const b = current.boutiqueId;
    const [figures, repayments, methods, sellers, days, tarifs] =
      await Promise.all([
        this.repository.salesFigures(b, range),
        this.repository.repayments(b, range),
        this.repository.byMethod(b, range),
        this.repository.bySeller(b, range),
        this.repository.byDay(b, range),
        this.repository.byTarif(b, range),
      ]);
    return {
      from,
      to,
      nombre: figures.nombre,
      total: Number(figures.total),
      encaisse: Number(figures.regle + repayments),
      credit: Number(figures.credit),
      remises: Number(figures.remises),
      marge: Number(figures.margeLignes - figures.remises),
      margeSurPct: costKnownPercent(figures),
      parMoyen: methods.map((m) => ({
        moyen: m.moyen,
        montant: Number(m.montant),
      })),
      parVendeur: sellers.map((s) => ({
        vendeurId: s.vendeurId,
        vendeur: s.vendeur,
        nombre: s.nombre,
        total: Number(s.total),
      })),
      parTarif: orderedTarifs(tarifs),
      parJour: days.map((d) => ({
        date: d.date,
        nombre: d.nombre,
        total: Number(d.total),
      })),
    };
  }

  async topProducts(
    current: AuthenticatedUser,
    query: TopProductsQueryDto,
    now: Date = new Date(),
  ): Promise<TopProductsDto> {
    const { range } = resolvePeriod(query, now);
    const by = query.par ?? 'montant';
    const rows = await this.repository.topProducts(
      current.boutiqueId,
      range,
      by,
      query.limit ?? 10,
    );
    return {
      par: by,
      produits: rows.map((r) => ({
        productId: r.productId,
        nom: r.nom,
        quantite: r.quantite,
        montant: Number(r.montant),
      })),
    };
  }

  /** Prix réellement pratiqués, par produit et par vendeur (RG-26). */
  async prices(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto,
    now: Date = new Date(),
  ): Promise<PricesReportDto> {
    const { range } = resolvePeriod(query, now);
    return {
      lignes: await this.repository.practicedPrices(
        current.boutiqueId,
        range,
        100,
      ),
    };
  }

  async stockReport(
    current: AuthenticatedUser,
    query: StockReportQueryDto,
    now: Date = new Date(),
  ): Promise<StockReportDto> {
    const { range } = resolvePeriod(query, now);
    const days = query.jours ?? 30;
    const b = current.boutiqueId;
    const [summary, losses, dormant] = await Promise.all([
      this.stock.summary(current, now),
      this.repository.losses(b, range),
      this.repository.dormant(b, new Date(now.getTime() - days * DAY_MS), 20),
    ]);
    return {
      valeur: summary.valeurTotale,
      produits: summary.produits,
      pertes: losses.map((l) => ({
        motif: l.motif,
        mouvements: l.mouvements,
        quantite: l.quantite,
        valeur: Number(l.valeur),
      })),
      totalPertes: Number(losses.reduce((sum, l) => sum + l.valeur, 0n)),
      jours: days,
      dorment: dormant.map((d) => ({
        productId: d.productId,
        nom: d.nom,
        stock: d.stock,
        valeur: Number(d.valeur),
        derniereVente: d.derniereVente?.toISOString() ?? null,
      })),
    };
  }

  expensesReport(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto,
    now: Date = new Date(),
  ): Promise<ExpensesSummaryDto> {
    const { from, to } = resolvePeriod(query, now);
    return this.expenses.summary(current, { from, to } as ListExpensesQueryDto);
  }

  async debts(current: AuthenticatedUser): Promise<DebtsReportDto> {
    const [summary, page] = await Promise.all([
      this.customers.summary(current),
      this.customers.list(current, {
        page: 1,
        limit: 20,
        skip: 0,
        sortBy: 'dette',
        sortOrder: 'desc',
        avecDette: true,
      }),
    ]);
    return {
      totalDette: summary.totalDette,
      avecDette: summary.avecDette,
      clients: page.items.map((c) => ({
        id: c.id,
        nom: c.nom,
        telephone: c.telephone,
        dette: c.dette,
      })),
    };
  }
}

/** Détail, gros, puis non classé : toujours dans cet ordre, même quand un tarif est à zéro. */
function orderedTarifs(
  rows: readonly TarifRow[],
): { tarif: 'DETAIL' | 'GROS' | null; ventes: number; montant: number }[] {
  return (['DETAIL', 'GROS', null] as const)
    .map((tarif) => ({ tarif, row: rows.find((r) => r.tarif === tarif) }))
    .filter(({ tarif, row }) => tarif !== null || row !== undefined)
    .map(({ tarif, row }) => ({
      tarif,
      ventes: row?.ventes ?? 0,
      montant: Number(row?.montant ?? 0n),
    }));
}
