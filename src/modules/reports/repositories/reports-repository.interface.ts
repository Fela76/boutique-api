export const REPORTS_REPOSITORY = Symbol('REPORTS_REPOSITORY');

/** Une période en instants (UTC) : de `from` inclus à `to` inclus. */
export interface Range {
  from: Date;
  to: Date;
}

export interface SalesFigures {
  nombre: number;
  total: bigint;
  /** Paiements reçus sur ces ventes (RG-07 : seul le montant réglé compte). */
  regle: bigint;
  credit: bigint;
  remises: bigint;
  /** Marge brute des lignes : prix vendu − coût de revient du moment (RG-05). */
  margeLignes: bigint;
  /** Total des lignes vendues, et part de ce total dont le coût est connu (ADR 0011). Absents : tout est connu. */
  lignesTotal?: bigint;
  lignesCoutConnu?: bigint;
}

export interface RecentSale {
  id: string;
  numero: string;
  statut: 'VALIDEE' | 'ANNULEE';
  total: bigint;
  occurredAt: Date;
  /** Nom du client, `null` pour une vente sans client. */
  clientNom: string | null;
  /** Premier moyen de paiement de la vente. */
  moyen: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO' | null;
}

export interface TarifRow {
  /** `null` : ventes d'avant les tarifs. */
  tarif: 'DETAIL' | 'GROS' | null;
  ventes: number;
  montant: bigint;
}

export interface LossRow {
  motif: string;
  mouvements: number;
  quantite: number;
  valeur: bigint;
}

export interface DormantRow {
  productId: string;
  nom: string;
  stock: number;
  valeur: bigint;
  derniereVente: Date | null;
}

export interface IReportsRepository {
  /** Le nom de la boutique, pour l'en-tête des exports. */
  shopName(boutiqueId: string): Promise<string>;

  /** Chiffres des ventes validées de la période (hors annulées). */
  salesFigures(boutiqueId: string, range: Range): Promise<SalesFigures>;

  /** Remboursements de dettes clients reçus pendant la période (RG-09). */
  repayments(boutiqueId: string, range: Range): Promise<bigint>;

  /** Dépenses actives dont la date tombe dans la période (AAAA-MM-JJ). */
  expensesTotal(boutiqueId: string, from: string, to: string): Promise<bigint>;

  recentSales(boutiqueId: string, take: number): Promise<RecentSale[]>;

  openAnomalies(boutiqueId: string): Promise<number>;

  byMethod(
    boutiqueId: string,
    range: Range,
  ): Promise<
    { moyen: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO'; montant: bigint }[]
  >;

  bySeller(
    boutiqueId: string,
    range: Range,
  ): Promise<
    { vendeurId: string; vendeur: string; nombre: number; total: bigint }[]
  >;

  byDay(
    boutiqueId: string,
    range: Range,
  ): Promise<{ date: string; nombre: number; total: bigint }[]>;

  /** Les lignes des ventes validées, par tarif (détail, gros, non classé). */
  byTarif(boutiqueId: string, range: Range): Promise<TarifRow[]>;

  topProducts(
    boutiqueId: string,
    range: Range,
    by: 'quantite' | 'montant',
    limit: number,
  ): Promise<
    { productId: string; nom: string; quantite: number; montant: bigint }[]
  >;

  practicedPrices(
    boutiqueId: string,
    range: Range,
    limit: number,
  ): Promise<
    {
      productId: string;
      nom: string;
      libelle: string;
      tarif: 'DETAIL' | 'GROS' | null;
      vendeurId: string;
      vendeur: string;
      quantite: number;
      prixMoyen: number;
      prixBas: number;
      prixHaut: number;
      ecartMoyen: number | null;
    }[]
  >;

  losses(boutiqueId: string, range: Range): Promise<LossRow[]>;

  dormant(
    boutiqueId: string,
    since: Date,
    limit: number,
  ): Promise<DormantRow[]>;
}
