import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import type {
  CustomerChanges,
  CustomerHistory,
  CustomerListFilters,
  CustomerPaymentInput,
  CustomerRow,
  CustomersSummary,
  ICustomersRepository,
  NewCustomer,
  PayCustomerOutcome,
} from './customers-repository.interface';

interface DbRow {
  id: string;
  nom: string;
  telephone: string | null;
  quartier: string | null;
  adresse: string | null;
  observations: string | null;
  actif: boolean;
  /** Le montant en texte : un `bigint` ne passe pas par JSON. */
  dette_text: string;
  ventes: number;
  created_at: Date;
}

/** Ce que doit un client : restes dus de ses ventes validées moins ses remboursements. Jamais négatif. */
const DEBT = Prisma.sql`GREATEST(
  COALESCE((SELECT SUM(sa."reste_du") FROM "sales" sa WHERE sa."customer_id" = c."id" AND sa."statut" = 'VALIDEE'), 0)
  - COALESCE((SELECT SUM(cp."montant") FROM "customer_payments" cp WHERE cp."customer_id" = c."id"), 0),
  0)`;

const VENTES = Prisma.sql`(SELECT COUNT(*) FROM "sales" sa WHERE sa."customer_id" = c."id" AND sa."statut" = 'VALIDEE')::int`;

const escapeLike = (text: string): string =>
  text.replace(/[\\%_]/g, (char) => `\\${char}`);

const onlyDigits = (text: string): string => text.replace(/\D/g, '');

function toRow(row: DbRow): CustomerRow {
  return {
    id: row.id,
    nom: row.nom,
    telephone: row.telephone,
    quartier: row.quartier,
    adresse: row.adresse,
    observations: row.observations,
    actif: row.actif,
    dette: BigInt(row.dette_text),
    ventes: row.ventes,
    createdAt: row.created_at,
  };
}

@Injectable()
export class PrismaCustomersRepository implements ICustomersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: CustomerListFilters,
  ): Promise<{ items: CustomerRow[]; total: number }> {
    const base = this.base(boutiqueId, filters);
    const direction =
      filters.sortOrder === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const order =
      filters.sortBy === 'dette'
        ? Prisma.sql`t."dette" ${direction}, t."nom" ASC, t."id" ASC`
        : Prisma.sql`LOWER(t."nom") ${direction}, t."id" ASC`;
    const where =
      filters.avecDette === true
        ? Prisma.sql`WHERE t."dette" > 0`
        : Prisma.empty;
    const [rows, counted] = await Promise.all([
      this.prisma.$queryRaw<DbRow[]>(Prisma.sql`
        SELECT t.* FROM (${base}) t ${where}
        ORDER BY ${order}
        LIMIT ${filters.take} OFFSET ${filters.skip}`),
      this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
        SELECT COUNT(*)::int AS total FROM (${base}) t ${where}`),
    ]);
    return { items: rows.map(toRow), total: counted[0]?.total ?? 0 };
  }

  async summary(boutiqueId: string): Promise<CustomersSummary> {
    const rows = await this.prisma.$queryRaw<{ total: string; avec: number }[]>(
      Prisma.sql`
      SELECT COALESCE(SUM(t."dette"), 0)::text AS total,
             (COUNT(*) FILTER (WHERE t."dette" > 0))::int AS avec
      FROM (${this.base(boutiqueId, {})}) t`,
    );
    return {
      totalDette: BigInt(rows[0]?.total ?? '0'),
      avecDette: rows[0]?.avec ?? 0,
    };
  }

  async findById(id: string, boutiqueId: string): Promise<CustomerRow | null> {
    const rows = await this.prisma.$queryRaw<DbRow[]>(Prisma.sql`
      SELECT t.* FROM (${this.base(boutiqueId, {})}) t WHERE t."id" = ${id}::uuid`);
    const row = rows[0];
    return row === undefined ? null : toRow(row);
  }

  async findByPhone(
    boutiqueId: string,
    phone: string,
  ): Promise<{ id: string; nom: string } | null> {
    // Les 9 derniers chiffres : « 622 11 22 33 » et « +224 622 11 22 33 » sont le même numéro.
    const digits = onlyDigits(phone);
    if (digits === '') {
      return null;
    }
    const rows = await this.prisma.$queryRaw<{ id: string; nom: string }[]>`
      SELECT "id", "nom" FROM "customers"
      WHERE "boutique_id" = ${boutiqueId}::uuid AND "actif" = TRUE
        AND RIGHT(regexp_replace(COALESCE("telephone", ''), '[^0-9]', '', 'g'), 9) = ${digits.slice(-9)}
      ORDER BY "created_at" ASC LIMIT 1`;
    return rows[0] ?? null;
  }

  async create(boutiqueId: string, input: NewCustomer): Promise<CustomerRow> {
    const existing = await this.findById(input.id, boutiqueId);
    if (existing !== null) {
      return existing;
    }
    try {
      await this.prisma.customer.create({ data: { boutiqueId, ...input } });
    } catch (error) {
      // Deux envois simultanés du même client : l'un des deux gagne, l'autre relit.
      const replay =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002';
      if (!replay) {
        throw error;
      }
    }
    const created = await this.findById(input.id, boutiqueId);
    if (created === null) {
      throw new Error('Client créé mais introuvable.');
    }
    return created;
  }

  async update(
    id: string,
    boutiqueId: string,
    changes: CustomerChanges,
  ): Promise<CustomerRow | null> {
    const { count } = await this.prisma.customer.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    return count === 0 ? null : this.findById(id, boutiqueId);
  }

  async history(id: string, boutiqueId: string): Promise<CustomerHistory> {
    const [sales, payments] = await Promise.all([
      this.prisma.sale.findMany({
        where: { customerId: id, boutiqueId },
        orderBy: { occurredAt: 'desc' },
        take: 50,
        select: {
          id: true,
          numero: true,
          statut: true,
          total: true,
          resteDu: true,
          occurredAt: true,
        },
      }),
      this.prisma.customerPayment.findMany({
        where: { customerId: id, boutiqueId },
        orderBy: { occurredAt: 'desc' },
        take: 50,
        select: {
          id: true,
          montant: true,
          moyen: true,
          reference: true,
          occurredAt: true,
        },
      }),
    ]);
    return { ventes: sales, paiements: payments };
  }

  pay(
    boutiqueId: string,
    customerId: string,
    input: CustomerPaymentInput,
  ): Promise<PayCustomerOutcome> {
    return this.prisma.$transaction(async (tx) => {
      // Verrou sur le client : deux remboursements simultanés ne dépassent jamais la dette.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "customers"
        WHERE "id" = ${customerId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
        FOR UPDATE`;
      if (locked.length === 0) {
        return { kind: 'notFound' } as const;
      }
      const replay = await tx.customerPayment.findFirst({
        where: { id: input.id, boutiqueId },
        select: { id: true },
      });
      if (replay !== null) {
        return { kind: 'paid' } as const;
      }
      const debt = await tx.$queryRaw<{ dette: string }[]>`
        SELECT GREATEST(
          COALESCE((SELECT SUM("reste_du") FROM "sales"
                    WHERE "customer_id" = ${customerId}::uuid AND "statut" = 'VALIDEE'), 0)
          - COALESCE((SELECT SUM("montant") FROM "customer_payments"
                      WHERE "customer_id" = ${customerId}::uuid), 0),
          0)::text AS "dette"`;
      const resteDu = BigInt(debt[0]?.dette ?? '0');
      const exceeds = input.montant > resteDu;
      if (exceeds && input.allowExceed !== true) {
        return { kind: 'exceeds', resteDu } as const;
      }
      await tx.customerPayment.create({
        data: {
          id: input.id,
          boutiqueId,
          customerId,
          montant: input.montant,
          moyen: input.moyen,
          reference: input.reference,
          userId: input.userId,
          deviceId: input.deviceId,
          occurredAt: input.occurredAt,
        },
      });
      await recordAudit(tx, {
        boutiqueId,
        userId: input.userId,
        deviceId: input.deviceId,
        action: 'customer.payment',
        entityType: 'customer',
        entityId: customerId,
        apres: {
          paiementId: input.id,
          montant: Number(input.montant),
          moyen: input.moyen,
          resteDuAvant: Number(resteDu),
        },
      });
      if (exceeds) {
        await tx.anomaly.create({
          data: {
            boutiqueId,
            type: 'DETTE_NEGATIVE',
            entityType: 'customer_payment',
            entityId: input.id,
            message: `Remboursement de ${String(input.montant)} GNF alors que la dette n'était que de ${String(resteDu)} GNF.`,
          },
        });
      }
      return { kind: 'paid' } as const;
    });
  }

  /** Les clients de la boutique avec leur dette et leur nombre de ventes, filtrés par recherche et statut. */
  private base(
    boutiqueId: string,
    filters: { search?: string; actif?: boolean },
  ): Prisma.Sql {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`c."boutique_id" = ${boutiqueId}::uuid`,
    ];
    if (filters.actif !== undefined) {
      conditions.push(Prisma.sql`c."actif" = ${filters.actif}`);
    }
    const search = filters.search?.trim();
    if (search !== undefined && search !== '') {
      const like = `%${escapeLike(search)}%`;
      const digits = onlyDigits(search);
      const phone =
        digits === ''
          ? Prisma.sql`FALSE`
          : Prisma.sql`regexp_replace(COALESCE(c."telephone", ''), '[^0-9]', '', 'g') LIKE ${`%${digits}%`}`;
      conditions.push(Prisma.sql`(
        c."nom" ILIKE ${like} OR c."quartier" ILIKE ${like} OR ${phone}
      )`);
    }
    return Prisma.sql`
      SELECT c."id", c."nom", c."telephone", c."quartier", c."adresse", c."observations",
             c."actif", c."created_at",
             ${DEBT}::text AS "dette_text", ${DEBT} AS "dette", ${VENTES} AS "ventes"
      FROM "customers" c
      WHERE ${Prisma.join(conditions, ' AND ')}`;
  }
}
