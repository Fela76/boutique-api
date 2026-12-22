import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import type { ReportPeriodQueryDto } from './dto/reports.dto';
import { buildReportPdf } from './export/report-pdf';
import type {
  ExportFormat,
  ExportedReport,
  ReportDocument,
} from './export/report-document';
import { buildReportXlsx } from './export/report-xlsx';
import {
  REPORTS_REPOSITORY,
  type IReportsRepository,
} from './repositories/reports-repository.interface';
import { ReportsService, resolvePeriod } from './reports.service';

type SalesReport = Awaited<ReturnType<ReportsService['sales']>>;
type PricesReport = Awaited<ReturnType<ReportsService['prices']>>;

export const REPORT_KINDS = [
  'ventes',
  'meilleures-ventes',
  'stock',
  'depenses',
  'dettes',
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

const XLSX_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const METHODS: Record<string, string> = {
  ESPECES: 'Espèces',
  ORANGE_MONEY: 'Orange Money',
  MTN_MOMO: 'MTN MoMo',
};

function tarifLabel(tarif: 'DETAIL' | 'GROS' | null): string {
  if (tarif === 'DETAIL') return 'Détail';
  return tarif === 'GROS' ? 'Gros' : 'Non classé';
}

const REASONS: Record<string, string> = {
  PRODUIT_ENDOMMAGE: 'Produit endommagé',
  DATE_DEPASSEE: 'Date dépassée',
  PRODUIT_MANQUANT: 'Produit manquant',
  CONSOMMATION_BOUTIQUE: 'Consommation de la boutique',
  RETOUR_FOURNISSEUR: 'Retour au fournisseur',
  ERREUR_SAISIE: 'Erreur de saisie',
  COMPTAGE: 'Comptage',
  AUTRE: 'Autre',
};

/** `2026-12-02` → `02/12/2026`. */
const dmy = (day: string): string => day.split('-').reverse().join('/');

/**
 * Les rapports en PDF et en Excel (RAP-05, D-03) : mêmes chiffres que l'écran, mis en forme avec
 * l'en-tête de la boutique, la période et la date d'export.
 */
@Injectable()
export class ReportsExportService {
  constructor(
    @Inject(REPORTS_REPOSITORY) private readonly repository: IReportsRepository,
    private readonly reports: ReportsService,
  ) {}

  async export(
    kind: ReportKind,
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto & {
      par?: 'quantite' | 'montant';
      jours?: number;
    },
    format: ExportFormat,
    now: Date = new Date(),
  ): Promise<ExportedReport> {
    const shop = await this.repository.shopName(current.boutiqueId);
    const document = await this.document(kind, current, query, shop, now);
    const stamp =
      kind === 'dettes'
        ? now.toISOString().slice(0, 10)
        : this.stamp(query, now);
    return {
      content:
        format === 'pdf'
          ? await buildReportPdf(document)
          : await buildReportXlsx(document),
      type: format === 'pdf' ? 'application/pdf' : XLSX_TYPE,
      filename: `rapport-${kind}-${stamp}.${format}`,
    };
  }

  private stamp(query: ReportPeriodQueryDto, now: Date): string {
    const { from, to } = resolvePeriod(query, now);
    return `${from}_${to}`;
  }

  private async document(
    kind: ReportKind,
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto & {
      par?: 'quantite' | 'montant';
      jours?: number;
    },
    shop: string,
    now: Date,
  ): Promise<ReportDocument> {
    const { from, to } = resolvePeriod(query, now);
    const base = {
      shop,
      generatedAt: now,
      period: `Du ${dmy(from)} au ${dmy(to)}`,
    };
    switch (kind) {
      case 'ventes':
        return this.salesDocument(current, query, base, now);
      case 'meilleures-ventes':
        return this.topDocument(current, query, base, now);
      case 'stock':
        return this.stockDocument(current, query, base, now);
      case 'depenses':
        return this.expensesDocument(current, query, base, now);
      case 'dettes':
        return this.debtsDocument(current, { shop, generatedAt: now });
    }
  }

  private async salesDocument(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto,
    base: { shop: string; generatedAt: Date; period: string },
    now: Date,
  ): Promise<ReportDocument> {
    const [sales, top, prices] = await Promise.all([
      this.reports.sales(current, query, now),
      this.reports.topProducts(current, { ...query, par: 'montant' }, now),
      this.reports.prices(current, query, now),
    ]);
    return {
      ...base,
      title: 'Rapport des ventes',
      figures: [
        { label: 'Nombre de ventes', value: sales.nombre, kind: 'number' },
        { label: 'Total des ventes', value: sales.total, kind: 'money' },
        {
          label: 'Encaissé (avec les dettes remboursées)',
          value: sales.encaisse,
          kind: 'money',
        },
        { label: 'Vendu à crédit', value: sales.credit, kind: 'money' },
        { label: 'Remises', value: sales.remises, kind: 'money' },
        {
          label: 'Marge estimée (au coût de revient)',
          value: sales.marge,
          kind: 'money',
        },
      ],
      sections: [
        ...this.salesBreakdowns(sales),
        this.topSection(top.produits),
        this.pricesSection(prices),
      ],
    };
  }

  private salesBreakdowns(sales: SalesReport): ReportDocument['sections'] {
    return [
      {
        title: 'Par moyen de paiement',
        columns: [
          { header: 'Moyen', kind: 'text' },
          { header: 'Montant', kind: 'money' },
        ],
        rows: sales.parMoyen.map((m) => [
          METHODS[m.moyen] ?? m.moyen,
          m.montant,
        ]),
        empty: 'Aucun paiement sur cette période.',
      },
      {
        title: 'Par vendeur',
        columns: [
          { header: 'Vendeur', kind: 'text' },
          { header: 'Ventes', kind: 'number' },
          { header: 'Total', kind: 'money' },
        ],
        rows: sales.parVendeur.map((s) => [s.vendeur, s.nombre, s.total]),
        empty: 'Aucune vente sur cette période.',
      },
      {
        title: 'Par tarif',
        columns: [
          { header: 'Tarif', kind: 'text' },
          { header: 'Ventes', kind: 'number' },
          { header: 'Montant', kind: 'money' },
        ],
        rows: sales.parTarif.map((t) => [
          tarifLabel(t.tarif),
          t.ventes,
          t.montant,
        ]),
        empty: 'Aucune vente sur cette période.',
      },
      {
        title: 'Par jour',
        columns: [
          { header: 'Jour', kind: 'text' },
          { header: 'Ventes', kind: 'number' },
          { header: 'Total', kind: 'money' },
        ],
        rows: sales.parJour.map((d) => [dmy(d.date), d.nombre, d.total]),
        empty: 'Aucune vente sur cette période.',
      },
    ];
  }

  private pricesSection(
    prices: PricesReport,
  ): ReportDocument['sections'][number] {
    return {
      title: 'Prix pratiqués par produit',
      columns: [
        { header: 'Produit', kind: 'text' },
        { header: 'Tarif', kind: 'text' },
        { header: 'Vendeur', kind: 'text' },
        { header: 'Prix le plus bas', kind: 'money' },
        { header: 'Prix moyen', kind: 'money' },
        { header: 'Prix le plus haut', kind: 'money' },
      ],
      rows: prices.lignes.map((p) => [
        `${p.nom} (${p.libelle})`,
        tarifLabel(p.tarif),
        p.vendeur,
        p.prixBas,
        p.prixMoyen,
        p.prixHaut,
      ]),
      empty: 'Aucune vente sur cette période.',
    };
  }

  private topSection(
    products: { nom: string; quantite: number; montant: number }[],
  ): ReportDocument['sections'][number] {
    return {
      title: 'Meilleures ventes',
      columns: [
        { header: 'Produit', kind: 'text' },
        { header: 'Quantité vendue', kind: 'number' },
        { header: 'Montant', kind: 'money' },
      ],
      rows: products.map((p) => [p.nom, p.quantite, p.montant]),
      empty: 'Aucune vente sur cette période.',
    };
  }

  private async topDocument(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto & { par?: 'quantite' | 'montant' },
    base: { shop: string; generatedAt: Date; period: string },
    now: Date,
  ): Promise<ReportDocument> {
    const top = await this.reports.topProducts(current, query, now);
    return {
      ...base,
      title: `Meilleures ventes (classées par ${top.par === 'quantite' ? 'quantité' : 'montant'})`,
      figures: [],
      sections: [this.topSection(top.produits)],
    };
  }

  private async stockDocument(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto & { jours?: number },
    base: { shop: string; generatedAt: Date; period: string },
    now: Date,
  ): Promise<ReportDocument> {
    const stock = await this.reports.stockReport(current, query, now);
    return {
      ...base,
      title: 'Rapport du stock',
      figures: [
        {
          label: 'Valeur du stock (au coût de revient)',
          value: stock.valeur,
          kind: 'money',
        },
        { label: 'Produits actifs', value: stock.produits, kind: 'number' },
        {
          label: 'Pertes de la période',
          value: stock.totalPertes,
          kind: 'money',
        },
      ],
      sections: [
        {
          title: 'Pertes par motif',
          columns: [
            { header: 'Motif', kind: 'text' },
            { header: 'Mouvements', kind: 'number' },
            { header: 'Quantité', kind: 'number' },
            { header: 'Valeur', kind: 'money' },
          ],
          rows: stock.pertes.map((p) => [
            REASONS[p.motif] ?? p.motif,
            p.mouvements,
            p.quantite,
            p.valeur,
          ]),
          total: ['Total', null, null, stock.totalPertes],
          empty: 'Aucune perte sur cette période.',
        },
        {
          title: `Produits qui dorment (aucune vente depuis ${stock.jours} jours)`,
          columns: [
            { header: 'Produit', kind: 'text' },
            { header: 'Stock', kind: 'number' },
            { header: 'Valeur immobilisée', kind: 'money' },
            { header: 'Dernière vente', kind: 'text' },
          ],
          rows: stock.dorment.map((d) => [
            d.nom,
            d.stock,
            d.valeur,
            d.derniereVente === null
              ? 'Jamais vendu'
              : dmy(d.derniereVente.slice(0, 10)),
          ]),
          empty: 'Aucun produit ne dort.',
        },
      ],
    };
  }

  private async expensesDocument(
    current: AuthenticatedUser,
    query: ReportPeriodQueryDto,
    base: { shop: string; generatedAt: Date; period: string },
    now: Date,
  ): Promise<ReportDocument> {
    const expenses = await this.reports.expensesReport(current, query, now);
    return {
      ...base,
      title: 'Rapport des dépenses',
      figures: [
        { label: 'Total des dépenses', value: expenses.total, kind: 'money' },
        { label: 'Nombre de dépenses', value: expenses.nombre, kind: 'number' },
      ],
      sections: [
        {
          title: 'Par catégorie',
          columns: [
            { header: 'Catégorie', kind: 'text' },
            { header: 'Dépenses', kind: 'number' },
            { header: 'Total', kind: 'money' },
          ],
          rows: expenses.parCategorie.map((c) => [
            c.categorie,
            c.nombre,
            c.total,
          ]),
          total: ['Total', expenses.nombre, expenses.total],
          empty: 'Aucune dépense sur cette période.',
        },
      ],
    };
  }

  private async debtsDocument(
    current: AuthenticatedUser,
    base: { shop: string; generatedAt: Date },
  ): Promise<ReportDocument> {
    const debts = await this.reports.debts(current);
    return {
      ...base,
      period: null,
      title: 'Dettes des clients',
      figures: [
        {
          label: 'Total dû par les clients',
          value: debts.totalDette,
          kind: 'money',
        },
        {
          label: 'Clients qui doivent de l’argent',
          value: debts.avecDette,
          kind: 'number',
        },
      ],
      sections: [
        {
          title: 'Les plus gros débiteurs',
          columns: [
            { header: 'Client', kind: 'text' },
            { header: 'Téléphone', kind: 'text' },
            { header: 'Dette', kind: 'money' },
          ],
          rows: debts.clients.map((c) => [c.nom, c.telephone, c.dette]),
          empty: 'Aucune dette.',
        },
      ],
    };
  }
}
