import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  ISuppliersRepository,
  NewSupplier,
  SupplierChanges,
  SupplierListFilters,
  SupplierRow,
  SuppliersSummary,
} from './suppliers-repository.interface';

interface DbRow {
  id: string;
  nom: string;
  contact: string | null;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  email: string | null;
  actif: boolean;
  /** Le montant en texte : un `bigint` ne passe pas par JSON, un `numeric` arrive en Decimal. */
  dette_text: string;
  achats: number;
  created_at: Date;
}

/**
 * Ce qu'on doit à un fournisseur : la marchandise de ses achats moins ses
 * paiements. Un paiement compte pour le fournisseur de son achat même s'il n'a pas
 * lui-même de fournisseur renseigné. Jamais négatif.
 */
const DEBT = Prisma.sql`GREATEST(
  COALESCE((SELECT SUM(pu."total_marchandise") FROM "purchases" pu WHERE pu."supplier_id" = s."id"), 0)
  - COALESCE((
      SELECT SUM(sp."montant")
      FROM "supplier_payments" sp
      LEFT JOIN "purchases" pp ON pp."id" = sp."purchase_id"
      WHERE COALESCE(sp."supplier_id", pp."supplier_id") = s."id"
    ), 0),
  0)`;

const ACHATS = Prisma.sql`(SELECT COUNT(*) FROM "purchases" pu WHERE pu."supplier_id" = s."id")::int`;

const escapeLike = (text: string): string =>
  text.replace(/[\\%_]/g, (c) => `\\${c}`);

function toRow(row: DbRow): SupplierRow {
  return {
    id: row.id,
    nom: row.nom,
    contact: row.contact,
    telephone: row.telephone,
    quartier: row.quartier,
    adresse: row.adresse,
    email: row.email,
    actif: row.actif,
    dette: BigInt(row.dette_text),
    achats: row.achats,
    createdAt: row.created_at,
  };
}

@Injectable()
export class PrismaSuppliersRepository implements ISuppliersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: SupplierListFilters,
  ): Promise<{ items: SupplierRow[]; total: number }> {
    const base = this.base(boutiqueId, filters);
    const direction =
      filters.sortOrder === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const order =
      filters.sortBy === 'dette'
        ? Prisma.sql`t."dette" ${direction}, t."nom" ASC, t."id" ASC`
        : Prisma.sql`LOWER(t."nom") ${direction}, t."id" ASC`;
    const [rows, counted] = await Promise.all([
      this.prisma.$queryRaw<DbRow[]>(Prisma.sql`
        SELECT t.* FROM (${base}) t
        ${this.debtFilter(filters)}
        ORDER BY ${order}
        LIMIT ${filters.take} OFFSET ${filters.skip}`),
      this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
        SELECT COUNT(*)::int AS total FROM (${base}) t ${this.debtFilter(filters)}`),
    ]);
    return { items: rows.map(toRow), total: counted[0]?.total ?? 0 };
  }

  async summary(boutiqueId: string): Promise<SuppliersSummary> {
    const rows = await this.prisma.$queryRaw<
      { total: string; avec: number }[]
    >(Prisma.sql`
      SELECT COALESCE(SUM(t."dette"), 0)::text AS total,
             (COUNT(*) FILTER (WHERE t."dette" > 0))::int AS avec
      FROM (${this.base(boutiqueId, {})}) t`);
    return {
      totalDette: BigInt(rows[0]?.total ?? '0'),
      avecDette: rows[0]?.avec ?? 0,
    };
  }

  async findById(id: string, boutiqueId: string): Promise<SupplierRow | null> {
    const rows = await this.prisma.$queryRaw<DbRow[]>(Prisma.sql`
      SELECT t.* FROM (${this.base(boutiqueId, {})}) t WHERE t."id" = ${id}::uuid`);
    const row = rows[0];
    return row === undefined ? null : toRow(row);
  }

  async create(boutiqueId: string, input: NewSupplier): Promise<SupplierRow> {
    const id = input.id ?? randomUUID();
    await this.prisma.supplier.create({ data: { ...input, id, boutiqueId } });
    const created = await this.findById(id, boutiqueId);
    if (created === null) {
      throw new Error('Fournisseur créé mais introuvable.');
    }
    return created;
  }

  async update(
    id: string,
    boutiqueId: string,
    changes: SupplierChanges,
  ): Promise<SupplierRow | null> {
    const { count } = await this.prisma.supplier.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    return count === 0 ? null : this.findById(id, boutiqueId);
  }

  /** Les fournisseurs de la boutique avec leur dette et leur nombre d'achats, filtrés par recherche et statut. */
  private base(
    boutiqueId: string,
    filters: { search?: string; actif?: boolean },
  ): Prisma.Sql {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`s."boutique_id" = ${boutiqueId}::uuid`,
    ];
    if (filters.actif !== undefined) {
      conditions.push(Prisma.sql`s."actif" = ${filters.actif}`);
    }
    const search = filters.search?.trim();
    if (search !== undefined && search !== '') {
      const like = `%${escapeLike(search)}%`;
      const digits = search.replace(/\D/g, '');
      const phone =
        digits === ''
          ? Prisma.sql`FALSE`
          : Prisma.sql`regexp_replace(COALESCE(s."telephone", ''), '[^0-9]', '', 'g') LIKE ${`%${digits}%`}`;
      conditions.push(Prisma.sql`(
        s."nom" ILIKE ${like} OR s."contact" ILIKE ${like} OR s."quartier" ILIKE ${like} OR ${phone}
      )`);
    }
    return Prisma.sql`
      SELECT s."id", s."nom", s."contact", s."telephone", s."quartier", s."adresse",
             s."email", s."actif", s."created_at",
             ${DEBT}::text AS "dette_text", ${DEBT} AS "dette", ${ACHATS} AS "achats"
      FROM "suppliers" s
      WHERE ${Prisma.join(conditions, ' AND ')}`;
  }

  private debtFilter(
    filters: Pick<SupplierListFilters, 'avecDette'>,
  ): Prisma.Sql {
    return filters.avecDette === true
      ? Prisma.sql`WHERE t."dette" > 0`
      : Prisma.empty;
  }
}
