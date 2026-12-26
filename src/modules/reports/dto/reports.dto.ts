import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { EXPORT_FORMATS, type ExportFormat } from '../export/report-document';
import { FilterDate, PeriodEnd } from '../../../common/validation';

/** Une période en jours entiers. Absente, elle vaut « ce mois » (du 1er à aujourd'hui). */
export class ReportPeriodQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Premier jour (inclus). Défaut : le 1er du mois.',
  })
  @FilterDate({ optional: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Dernier jour (inclus). Défaut : aujourd’hui.',
  })
  @PeriodEnd('from')
  @FilterDate({ optional: true })
  to?: string;

  @ApiPropertyOptional({
    enum: EXPORT_FORMATS,
    description:
      'Absent : les chiffres en JSON. `pdf` ou `xlsx` : le même rapport en fichier à télécharger, avec l’en-tête de la boutique, la période et la date d’export (RAP-05).',
  })
  @IsOptional()
  @IsIn(EXPORT_FORMATS)
  format?: ExportFormat;
}

/** `GET /reports/debts` : pas de période, seulement le format. */
export class DebtsQueryDto {
  @ApiPropertyOptional({
    enum: EXPORT_FORMATS,
    description: '`pdf` ou `xlsx` : le rapport en fichier.',
  })
  @IsOptional()
  @IsIn(EXPORT_FORMATS)
  format?: ExportFormat;
}

export class TopProductsQueryDto extends ReportPeriodQueryDto {
  @ApiPropertyOptional({
    enum: ['quantite', 'montant'],
    default: 'montant',
    description: 'Classer par quantité vendue ou par montant (RAP-03).',
  })
  @IsOptional()
  @IsIn(['quantite', 'montant'])
  par?: 'quantite' | 'montant';

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class StockReportQueryDto extends ReportPeriodQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 365,
    default: 30,
    description:
      'Un produit « dort » s’il a du stock et aucune vente depuis ce nombre de jours.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  jours?: number;
}

/* ───────── Accueil ───────── */

export class DashboardSalesDto {
  @ApiProperty({
    description: 'Ventes validées du jour (RG-10 : hors annulées).',
  })
  nombre!: number;

  @ApiProperty({
    description: 'Total des ventes validées du jour, payées ou à crédit, GNF.',
  })
  total!: number;

  @ApiProperty({ description: 'Le reste dû des ventes à crédit du jour, GNF.' })
  credit!: number;
}

export class DashboardWatchDto {
  @ApiProperty({
    description:
      'Produits à stock faible (au seuil d’alerte ou en dessous, sans être épuisés).',
  })
  stockFaible!: number;

  @ApiProperty({ description: 'Produits épuisés ou négatifs.' })
  epuises!: number;

  @ApiProperty({ description: 'Produits en stock bientôt périmés.' })
  bientotPerimes!: number;

  @ApiProperty({ description: 'Ventes à vérifier (anomalies non traitées).' })
  ventesAVerifier!: number;
}

export class RecentSaleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'A1-000042' })
  numero!: string;

  @ApiProperty({ enum: ['VALIDEE', 'ANNULEE'] })
  statut!: 'VALIDEE' | 'ANNULEE';

  @ApiProperty()
  total!: number;

  @ApiProperty({ example: '2026-12-02T09:15:00.000Z' })
  occurredAt!: string;

  @ApiProperty({ nullable: true, type: String, example: 'Aminata K.' })
  clientNom!: string | null;

  @ApiProperty({
    nullable: true,
    enum: ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'],
    description: 'Premier moyen de paiement de la vente.',
  })
  moyen!: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO' | null;
}

export class DashboardDto {
  @ApiProperty({ example: '2026-12-02', description: 'Le jour des chiffres.' })
  date!: string;

  @ApiProperty({ type: DashboardSalesDto })
  ventes!: DashboardSalesDto;

  @ApiProperty({
    description:
      'Montant encaissé aujourd’hui (RG-09) : paiements des ventes du jour + remboursements de dettes reçus aujourd’hui, GNF.',
  })
  encaisse!: number;

  @ApiProperty({
    description:
      'Dont remboursements de dettes clients reçus aujourd’hui, GNF.',
  })
  remboursements!: number;

  @ApiProperty({
    description:
      'Bénéfice estimé du jour au coût de revient (RG-05, RG-06) : lignes vendues − coût − remises, GNF. Les dépenses ne sont pas déduites.',
  })
  beneficeEstime!: number;

  @ApiProperty({
    description:
      'Part des ventes du jour (0 à 100) dont le coût est connu : le bénéfice n’est calculé que sur elles. 100 quand tous les prix d’achat sont connus.',
  })
  beneficeSurPct!: number;

  @ApiProperty({ description: 'Dépenses actives du jour, GNF.' })
  depenses!: number;

  @ApiProperty({ type: DashboardWatchDto })
  aSurveiller!: DashboardWatchDto;

  @ApiProperty({
    type: RecentSaleDto,
    isArray: true,
    description: 'Les 5 dernières ventes.',
  })
  dernieresVentes!: RecentSaleDto[];
}

/* ───────── Ventes ───────── */

export class MethodTotalDto {
  @ApiProperty({ enum: ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'] })
  moyen!: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';

  @ApiProperty()
  montant!: number;
}

export class SellerTotalDto {
  @ApiProperty({ format: 'uuid' })
  vendeurId!: string;

  @ApiProperty({ example: 'Aminata' })
  vendeur!: string;

  @ApiProperty()
  nombre!: number;

  @ApiProperty()
  total!: number;
}

export class TarifTotalDto {
  @ApiProperty({
    enum: ['DETAIL', 'GROS'],
    nullable: true,
    type: String,
    description:
      'Tarif des lignes. `null` : ventes d’avant les tarifs (« non classé »).',
  })
  tarif!: 'DETAIL' | 'GROS' | null;

  @ApiProperty({ description: 'Ventes qui ont au moins une ligne à ce tarif.' })
  ventes!: number;

  @ApiProperty({
    description: 'Montant des lignes à ce tarif, GNF, avant remise.',
  })
  montant!: number;
}

export class DayTotalDto {
  @ApiProperty({ example: '2026-12-02' })
  date!: string;

  @ApiProperty()
  nombre!: number;

  @ApiProperty()
  total!: number;
}

export class SalesReportDto {
  @ApiProperty({ example: '2026-12-01' })
  from!: string;

  @ApiProperty({ example: '2026-12-31' })
  to!: string;

  @ApiProperty()
  nombre!: number;

  @ApiProperty({ description: 'Total des ventes validées, GNF (RG-10).' })
  total!: number;

  @ApiProperty({
    description:
      'Paiements des ventes + remboursements de dettes de la période, GNF (RG-09).',
  })
  encaisse!: number;

  @ApiProperty()
  credit!: number;

  @ApiProperty()
  remises!: number;

  @ApiProperty({ description: 'Marge estimée au coût de revient, GNF.' })
  marge!: number;

  @ApiProperty({
    description:
      'Part des ventes de la période (0 à 100) dont le coût est connu : la marge n’est calculée que sur elles.',
  })
  margeSurPct!: number;

  @ApiProperty({
    type: MethodTotalDto,
    isArray: true,
    description: 'Ce qui a été payé par moyen de paiement.',
  })
  parMoyen!: MethodTotalDto[];

  @ApiProperty({ type: SellerTotalDto, isArray: true })
  parVendeur!: SellerTotalDto[];

  @ApiProperty({
    type: TarifTotalDto,
    isArray: true,
    description: 'Détail, gros, puis non classé (ventes d’avant les tarifs).',
  })
  parTarif!: TarifTotalDto[];

  @ApiProperty({
    type: DayTotalDto,
    isArray: true,
    description: 'Du plus ancien au plus récent.',
  })
  parJour!: DayTotalDto[];
}

export class TopProductDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ description: 'Quantité vendue, en unité de base.' })
  quantite!: number;

  @ApiProperty({ description: 'Montant vendu, GNF.' })
  montant!: number;
}

export class TopProductsDto {
  @ApiProperty({ enum: ['quantite', 'montant'] })
  par!: 'quantite' | 'montant';

  @ApiProperty({ type: TopProductDto, isArray: true })
  produits!: TopProductDto[];
}

/* ───────── Stock ───────── */

export class LossByReasonDto {
  @ApiProperty({ example: 'PRODUIT_ENDOMMAGE' })
  motif!: string;

  @ApiProperty({ description: 'Nombre de mouvements.' })
  mouvements!: number;

  @ApiProperty({ description: 'Quantité perdue, unité de base.' })
  quantite!: number;

  @ApiProperty({ description: 'Valeur perdue au coût du moment, GNF.' })
  valeur!: number;
}

export class DormantProductDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty()
  stock!: number;

  @ApiProperty({ description: 'Valeur immobilisée au coût de revient, GNF.' })
  valeur!: number;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2026-10-02T09:15:00.000Z',
    description: 'Dernière vente, ou rien si jamais vendu.',
  })
  derniereVente!: string | null;
}

export class StockReportDto {
  @ApiProperty({ description: 'Valeur du stock au coût de revient, GNF.' })
  valeur!: number;

  @ApiProperty({ description: 'Produits actifs.' })
  produits!: number;

  @ApiProperty({
    type: LossByReasonDto,
    isArray: true,
    description:
      'Sorties et corrections négatives de la période, par motif, la plus chère d’abord. Un mouvement annulé ne compte pas.',
  })
  pertes!: LossByReasonDto[];

  @ApiProperty({ description: 'Total des pertes de la période, GNF.' })
  totalPertes!: number;

  @ApiProperty({ example: 30 })
  jours!: number;

  @ApiProperty({
    type: DormantProductDto,
    isArray: true,
    description: 'Produits qui dorment, les plus chers d’abord (20 au plus).',
  })
  dorment!: DormantProductDto[];
}

/* ───────── Dettes ───────── */

export class DebtorDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty()
  dette!: number;
}

export class DebtsReportDto {
  @ApiProperty({ description: 'Total dû par tous les clients, GNF.' })
  totalDette!: number;

  @ApiProperty({ description: 'Clients qui doivent de l’argent.' })
  avecDette!: number;

  @ApiProperty({
    type: DebtorDto,
    isArray: true,
    description: 'Les 20 plus gros débiteurs.',
  })
  clients!: DebtorDto[];
}
