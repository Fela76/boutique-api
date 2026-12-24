import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  DormantRow,
  IReportsRepository,
  LossRow,
  Range,
  RecentSale,
  SalesFigures,
} from './reports-repository.interface';

/** Les montants et quantités sortent en texte : un `bigint` ne passe pas par JSON, un `numeric` arrive en Decimal. */
const big = (value: string | null): bigint =>
  BigInt((value ?? '0').split('.')[0] ?? '0');
const num = (value: string | null): number => Number(value ?? '0');

/** Marge des lignes au coût connu, et part du total vendu dont le coût est connu (ADR 0011). */
function marginFigures(
  line: { marge: string; total: string; connu: string } | undefined,
): Pick<SalesFigures, 'margeLignes' | 'lignesTotal' | 'lignesCoutConnu'> {
  return {
    margeLignes: big(line?.marge ?? null),
    lignesTotal: big(line?.total ?? null),
    lignesCoutConnu: big(line?.connu ?? null),
  };
}

@Injectable()
export class PrismaReportsRepository implements IReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async shopName(boutiqueId: string): Promise<string> {
    const shop = await this.prisma.boutique.findFirst({
      where: { id: boutiqueId },
      select: { nom: true },
    });
    return shop?.nom ?? 'Boutik';
  }

  async salesFigures(boutiqueId: string, range: Range): Promise<SalesFigures> {
    const [sales, lines] = await Promise.all([
      this.prisma.$queryRaw<
        {
          n: number;
          total: string;
          regle: string;
          credit: string;
          remises: string;
        }[]
      >(Prisma.sql`
        SELECT COUNT(*)::int AS n,
               COALESCE(SUM("total"), 0)::text AS total,
               COALESCE(SUM("montant_regle"), 0)::text AS regle,
               COALESCE(SUM("reste_du"), 0)::text AS credit,
               COALESCE(SUM("remise"), 0)::text AS remises
        FROM "sales"
        WHERE "boutique_id" = ${boutiqueId}::uuid AND "statut" = 'VALIDEE'
          AND "occurred_at" BETWEEN ${range.from} AND ${range.to}`),
      this.prisma.$queryRaw<
        { marge: string; total: string; connu: string }[]
      >(Prisma.sql`
        SELECT COALESCE(SUM(si."total_ligne" - ROUND(si."quantite" * si."cout_unitaire")) FILTER (WHERE si."cout_connu"), 0)::text AS marge,
               COALESCE(SUM(si."total_ligne"), 0)::text AS total,
               COALESCE(SUM(si."total_ligne") FILTER (WHERE si."cout_connu"), 0)::text AS connu
        FROM "sale_items" si
        JOIN "sales" s ON s."id" = si."sale_id"
        WHERE s."boutique_id" = ${boutiqueId}::uuid AND s."statut" = 'VALIDEE'
          AND s."occurred_at" BETWEEN ${range.from} AND ${range.to}`),
    ]);
    const row = sales[0];
    return {
      nombre: row?.n ?? 0,
      total: big(row?.total ?? null),
      regle: big(row?.regle ?? null),
      credit: big(row?.credit ?? null),
      remises: big(row?.remises ?? null),
      ...marginFigures(lines[0]),
    };
  }

  async repayments(boutiqueId: string, range: Range): Promise<bigint> {
    const result = await this.prisma.customerPayment.aggregate({
      where: { boutiqueId, occurredAt: { gte: range.from, lte: range.to } },
      _sum: { montant: true },
    });
    return result._sum.montant ?? 0n;
  }

  async expensesTotal(
    boutiqueId: string,
    from: string,
    to: string,
  ): Promise<bigint> {
    const result = await this.prisma.expense.aggregate({
      where: {
        boutiqueId,
        annuleeLe: null,
        date: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
      },
      _sum: { montant: true },
    });
    return result._sum.montant ?? 0n;
  }

  async recentSales(boutiqueId: string, take: number): Promise<RecentSale[]> {
    const rows = await this.prisma.sale.findMany({
      where: { boutiqueId },
      orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
      take,
      select: {
        id: true,
        numero: true,
        statut: true,
        total: true,
        occurredAt: true,
        customer: { select: { nom: true } },
        payments: {
          orderBy: { id: 'asc' },
          take: 1,
          select: { moyen: true },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      numero: row.numero,
      statut: row.statut,
      total: row.total,
      occurredAt: row.occurredAt,
      clientNom: row.customer?.nom ?? null,
      moyen: row.payments[0]?.moyen ?? null,
    }));
  }

  openAnomalies(boutiqueId: string): Promise<number> {
    return this.prisma.anomaly.count({ where: { boutiqueId, resolu: false } });
  }

  async byMethod(boutiqueId: string, range: Range) {
    const rows = await this.prisma.$queryRaw<
      { moyen: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO'; montant: string }[]
    >(Prisma.sql`
      SELECT sp."moyen"::text AS moyen, SUM(sp."montant")::text AS montant
      FROM "sale_payments" sp
      JOIN "sales" s ON s."id" = sp."sale_id"
      WHERE s."boutique_id" = ${boutiqueId}::uuid AND s."statut" = 'VALIDEE'
        AND s."occurred_at" BETWEEN ${range.from} AND ${range.to}
      GROUP BY sp."moyen" ORDER BY SUM(sp."montant") DESC`);
    return rows.map((r) => ({ moyen: r.moyen, montant: big(r.montant) }));
  }

  async bySeller(boutiqueId: string, range: Range) {
    const rows = await this.prisma.$queryRaw<
      { id: string; nom: string | null; n: number; total: string }[]
    >(Prisma.sql`
      SELECT s."user_id" AS id, u."nom" AS nom, COUNT(*)::int AS n, SUM(s."total")::text AS total
      FROM "sales" s
      LEFT JOIN "users" u ON u."id" = s."user_id" AND u."boutique_id" = s."boutique_id"
      WHERE s."boutique_id" = ${boutiqueId}::uuid AND s."statut" = 'VALIDEE'
        AND s."occurred_at" BETWEEN ${range.from} AND ${range.to}
      GROUP BY s."user_id", u."nom" ORDER BY SUM(s."total") DESC`);
    return rows.map((r) => ({
      vendeurId: r.id,
      vendeur: r.nom ?? '—',
      nombre: r.n,
      total: big(r.total),
    }));
  }

  async byDay(boutiqueId: string, range: Range) {
    const rows = await this.prisma.$queryRaw<
      { jour: string; n: number; total: string }[]
    >(Prisma.sql`
      SELECT to_char("occurred_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS jour,
             COUNT(*)::int AS n, SUM("total")::text AS total
      FROM "sales"
      WHERE "boutique_id" = ${boutiqueId}::uuid AND "statut" = 'VALIDEE'
        AND "occurred_at" BETWEEN ${range.from} AND ${range.to}
      GROUP BY jour ORDER BY jour ASC`);
    return rows.map((r) => ({
      date: r.jour,
      nombre: r.n,
      total: big(r.total),
    }));
  }

  async byTarif(boutiqueId: string, range: Range) {
    const rows = await this.prisma.$queryRaw<
      { tarif: 'DETAIL' | 'GROS' | null; n: number; montant: string }[]
    >(Prisma.sql`
      SELECT si."tarif"::text AS tarif, COUNT(DISTINCT s."id")::int AS n,
             SUM(si."total_ligne")::text AS montant
      FROM "sale_items" si
      JOIN "sales" s ON s."id" = si."sale_id"
      WHERE s."boutique_id" = ${boutiqueId}::uuid AND s."statut" = 'VALIDEE'
        AND s."occurred_at" BETWEEN ${range.from} AND ${range.to}
      GROUP BY si."tarif"`);
    return rows.map((r) => ({
      tarif: r.tarif,
      ventes: r.n,
      montant: big(r.montant),
    }));
  }

  async topProducts(
    boutiqueId: string,
    range: Range,
    by: 'quantite' | 'montant',
    limit: number,
  ) {
    const order =
      by === 'quantite'
        ? Prisma.sql`SUM(si."quantite")`
        : Prisma.sql`SUM(si."total_ligne")`;
    const rows = await this.prisma.$queryRaw<
      { id: string; nom: string; quantite: string; montant: string }[]
    >(Prisma.sql`
      SELECT si."product_id" AS id, MAX(si."nom_produit") AS nom,
             SUM(si."quantite")::text AS quantite, SUM(si."total_ligne")::text AS montant
      FROM "sale_items" si
      JOIN "sales" s ON s."id" = si."sale_id"
      WHERE s."boutique_id" = ${boutiqueId}::uuid AND s."statut" = 'VALIDEE'
        AND s."occurred_at" BETWEEN ${range.from} AND ${range.to}
      GROUP BY si."product_id" ORDER BY ${order} DESC, MAX(si."nom_produit") ASC
      LIMIT ${limit}`);
    return rows.map((r) => ({
      productId: r.id,
      nom: r.nom,
      quantite: num(r.quantite),
      montant: big(r.montant),
    }));
  }

  async practicedPrices(boutiqueId: string, range: Range, limit: number) {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        nom: string;
        libelle: string;
        tarif: 'DETAIL' | 'GROS' | null;
        vendeur_id: string;
        vendeur: string;
        quantite: string;
        prix_moyen: string;
        prix_bas: string;
        prix_haut: string;
        ecart_moyen: string | null;
      }[]
    >(Prisma.sql`
      SELECT si."product_id" AS id, MAX(si."nom_produit") AS nom,
             si."libelle_conditionnement" AS libelle, si."tarif"::text AS tarif,
             s."user_id" AS vendeur_id, MAX(u."nom") AS vendeur,
             SUM(si."quantite_saisie")::text AS quantite,
             ROUND(SUM(si."prix_unitaire_saisi" * si."quantite_saisie") / SUM(si."quantite_saisie"))::text AS prix_moyen,
             MIN(si."prix_unitaire_saisi")::text AS prix_bas,
             MAX(si."prix_unitaire_saisi")::text AS prix_haut,
             ROUND(SUM((si."prix_unitaire_saisi" - si."prix_indicatif") * si."quantite_saisie")
               / NULLIF(SUM(si."quantite_saisie") FILTER (WHERE si."prix_indicatif" IS NOT NULL), 0))::text AS ecart_moyen
      FROM "sale_items" si
      JOIN "sales" s ON s."id" = si."sale_id"
      JOIN "users" u ON u."id" = s."user_id"
      WHERE s."boutique_id" = ${boutiqueId}::uuid AND s."statut" = 'VALIDEE'
        AND s."occurred_at" BETWEEN ${range.from} AND ${range.to}
      GROUP BY si."product_id", si."libelle_conditionnement", si."tarif", s."user_id"
      ORDER BY SUM(si."total_ligne") DESC, MAX(si."nom_produit") ASC
      LIMIT ${limit}`);
    return rows.map((r) => ({
      productId: r.id,
      nom: r.nom,
      libelle: r.libelle,
      tarif: r.tarif,
      vendeurId: r.vendeur_id,
      vendeur: r.vendeur,
      quantite: num(r.quantite),
      prixMoyen: num(r.prix_moyen),
      prixBas: num(r.prix_bas),
      prixHaut: num(r.prix_haut),
      ecartMoyen: r.ecart_moyen === null ? null : num(r.ecart_moyen),
    }));
  }

  async losses(boutiqueId: string, range: Range): Promise<LossRow[]> {
    // Un mouvement déjà annulé par un mouvement inverse ne compte pas.
    const rows = await this.prisma.$queryRaw<
      { motif: string; n: number; quantite: string; valeur: string }[]
    >(Prisma.sql`
      SELECT m."motif"::text AS motif, COUNT(*)::int AS n,
             SUM(-m."quantite")::text AS quantite,
             SUM(ROUND(-m."quantite" * m."cout_unitaire"))::text AS valeur
      FROM "stock_movements" m
      WHERE m."boutique_id" = ${boutiqueId}::uuid
        AND m."type" IN ('SORTIE', 'CORRECTION') AND m."quantite" < 0 AND m."motif" IS NOT NULL
        AND m."occurred_at" BETWEEN ${range.from} AND ${range.to}
        AND NOT EXISTS (SELECT 1 FROM "stock_movements" r WHERE r."annule_mouvement_id" = m."id")
      GROUP BY m."motif"
      ORDER BY SUM(ROUND(-m."quantite" * m."cout_unitaire")) DESC`);
    return rows.map((r) => ({
      motif: r.motif,
      mouvements: r.n,
      quantite: num(r.quantite),
      valeur: big(r.valeur),
    }));
  }

  async dormant(
    boutiqueId: string,
    since: Date,
    limit: number,
  ): Promise<DormantRow[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        nom: string;
        stock: string;
        valeur: string;
        derniere: Date | null;
      }[]
    >(Prisma.sql`
      SELECT p."id", p."nom", s."quantite"::text AS stock,
             ROUND(s."quantite" * p."cout_revient")::text AS valeur,
             (SELECT MAX(m."occurred_at") FROM "stock_movements" m
               WHERE m."product_id" = p."id" AND m."type" = 'VENTE') AS derniere
      FROM "products" p
      JOIN "product_stock" s ON s."product_id" = p."id"
      WHERE p."boutique_id" = ${boutiqueId}::uuid AND p."actif" = TRUE AND s."quantite" > 0
        AND NOT EXISTS (
          SELECT 1 FROM "stock_movements" m
          WHERE m."product_id" = p."id" AND m."type" = 'VENTE' AND m."occurred_at" >= ${since})
      ORDER BY s."quantite" * p."cout_revient" DESC, p."nom" ASC
      LIMIT ${limit}`);
    return rows.map((r) => ({
      productId: r.id,
      nom: r.nom,
      stock: num(r.stock),
      valeur: big(r.valeur),
      derniereVente: r.derniere,
    }));
  }
}
