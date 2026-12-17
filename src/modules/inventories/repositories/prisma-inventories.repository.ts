import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { StockLedger } from '../../stock/stock-ledger';
import { applyCounts, movedSinceCounted } from './inventory-counts';
import type { InventoryStatusValue } from '../dto/inventory.dto';
import type {
  CreateOutcome,
  EditOutcome,
  IInventoriesRepository,
  InventoryDetailRow,
  InventoryFilters,
  InventoryLineRow,
  InventoryRow,
  OperationProduct,
  RecordInput,
  ValidateInput,
  ValidateOutcome,
} from './inventories-repository.interface';

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

/** Valider mille produits prend plus que les 5 secondes qu'une transaction Prisma accorde d'habitude. */
const VALIDATE_TIMEOUT_MS = 120_000;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

type InventoryRecord = Prisma.InventoryGetPayload<object>;

@Injectable()
export class PrismaInventoriesRepository implements IInventoriesRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  async list(
    boutiqueId: string,
    filters: InventoryFilters,
  ): Promise<{ items: InventoryRow[]; total: number }> {
    const search = filters.search?.trim();
    const where: Prisma.InventoryWhereInput = {
      boutiqueId,
      ...(filters.statut !== undefined ? { statut: filters.statut } : {}),
      ...(search !== undefined && search !== ''
        ? {
            OR: [
              { numero: { contains: search, mode: 'insensitive' } },
              { note: { contains: search, mode: 'insensitive' } },
              {
                items: {
                  some: {
                    product: { nom: { contains: search, mode: 'insensitive' } },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.inventory.findMany({
        where,
        orderBy: [{ createdAt: filters.sortOrder }, { id: 'asc' }],
        skip: filters.skip,
        take: filters.take,
      }),
      this.prisma.inventory.count({ where }),
    ]);
    return { items: await this.toRows(boutiqueId, records), total };
  }

  async findById(
    boutiqueId: string,
    id: string,
  ): Promise<InventoryDetailRow | null> {
    const record = await this.prisma.inventory.findFirst({
      where: { id, boutiqueId },
    });
    if (record === null) {
      return null;
    }
    const [inventory] = await this.toRows(boutiqueId, [record]);
    const items = await this.prisma.inventoryItem.findMany({
      where: { inventoryId: id },
      orderBy: [{ compteLe: 'desc' }, { productId: 'asc' }],
      include: {
        product: {
          select: {
            nom: true,
            imageUrl: true,
            category: { select: { id: true, nom: true } },
            coutRevient: true,
            unit: { select: { nom: true, decimale: true } },
            stock: { select: { quantite: true } },
          },
        },
      },
    });
    const moved =
      record.statut === 'EN_COURS'
        ? await movedSinceCounted(this.prisma, boutiqueId, id)
        : new Map<string, number>();
    const lines: InventoryLineRow[] = items.map((item) => ({
      bougeDepuis: moved.get(item.productId) ?? 0,
      productId: item.productId,
      nom: item.product.nom,
      imageUrl: item.product.imageUrl,
      category: item.product.category,
      unit: item.product.unit,
      quantiteComptee: toNumber(item.quantiteComptee),
      theoriqueFige:
        item.quantiteTheorique === null
          ? null
          : toNumber(item.quantiteTheorique),
      ecartFige: item.ecart === null ? null : toNumber(item.ecart),
      valeurEcartFige: item.valeurEcart,
      stockActuel:
        item.product.stock === null ? 0 : toNumber(item.product.stock.quantite),
      coutRevient: item.product.coutRevient,
    }));
    return inventory === undefined ? null : { inventory, lines };
  }

  async findProduct(
    boutiqueId: string,
    productId: string,
  ): Promise<OperationProduct | null> {
    return this.prisma.product.findFirst({
      where: { id: productId, boutiqueId },
      select: { id: true, unit: { select: { nom: true, decimale: true } } },
    });
  }

  async create(
    boutiqueId: string,
    input: { userId: string; note: string | null },
  ): Promise<CreateOutcome> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Un verrou par boutique : deux créations simultanées passent l'une après l'autre.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inventory:${boutiqueId}`}))`;
        const open = await tx.inventory.findFirst({
          where: { boutiqueId, statut: 'EN_COURS' },
          select: { id: true },
        });
        if (open !== null) {
          return { kind: 'alreadyOpen', inventoryId: open.id } as const;
        }
        const count = await tx.inventory.count({ where: { boutiqueId } });
        const id = randomUUID();
        await tx.inventory.create({
          data: {
            id,
            boutiqueId,
            numero: `INV-${String(count + 1).padStart(3, '0')}`,
            note: input.note,
            creeParId: input.userId,
          },
        });
        return { kind: 'created', id } as const;
      });
    } catch (error) {
      // L'index unique « une seule session en cours » est le dernier garde-fou.
      if (isUniqueViolation(error)) {
        const open = await this.prisma.inventory.findFirst({
          where: { boutiqueId, statut: 'EN_COURS' },
          select: { id: true },
        });
        if (open !== null) {
          return { kind: 'alreadyOpen', inventoryId: open.id };
        }
      }
      throw error;
    }
  }

  setCount(
    boutiqueId: string,
    id: string,
    productId: string,
    quantity: number,
    now: Date,
  ): Promise<EditOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const gate = await this.openGate(tx, boutiqueId, id);
      if (gate !== null) {
        return gate;
      }
      await tx.inventoryItem.upsert({
        where: { inventoryId_productId: { inventoryId: id, productId } },
        create: {
          id: randomUUID(),
          inventoryId: id,
          productId,
          quantiteComptee: quantity,
          compteLe: now,
        },
        update: { quantiteComptee: quantity, compteLe: now },
      });
      return { kind: 'ok' } as const;
    });
  }

  removeCount(
    boutiqueId: string,
    id: string,
    productId: string,
  ): Promise<EditOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const gate = await this.openGate(tx, boutiqueId, id);
      if (gate !== null) {
        return gate;
      }
      const { count } = await tx.inventoryItem.deleteMany({
        where: { inventoryId: id, productId },
      });
      return count === 0
        ? ({ kind: 'notFound' } as const)
        : ({ kind: 'ok' } as const);
    });
  }

  validate(
    boutiqueId: string,
    id: string,
    input: ValidateInput,
  ): Promise<ValidateOutcome> {
    return this.prisma.$transaction(
      async (tx) => {
        const gate = await this.openGate(tx, boutiqueId, id);
        if (gate !== null) {
          return gate;
        }
        // Toujours dans le même ordre : deux inventaires ne s'attendent jamais l'un l'autre.
        const items = await tx.inventoryItem.findMany({
          where: { inventoryId: id },
          orderBy: { productId: 'asc' },
        });
        if (items.length === 0) {
          return { kind: 'empty' } as const;
        }
        await applyCounts(tx, this.ledger, boutiqueId, id, items, input);
        await tx.inventory.update({
          where: { id },
          data: {
            statut: 'VALIDE',
            valideParId: input.userId,
            valideLe: input.now,
          },
        });
        return { kind: 'validated' } as const;
      },
      { maxWait: 10_000, timeout: VALIDATE_TIMEOUT_MS },
    );
  }

  /** Un inventaire compté et validé sur l'appareil, sans Internet : créé déjà validé. */
  record(boutiqueId: string, id: string, input: RecordInput): Promise<void> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inventory:${boutiqueId}`}))`;
        const known = await tx.inventory.findFirst({
          where: { id, boutiqueId },
          select: { id: true },
        });
        if (known !== null) return;
        const count = await tx.inventory.count({ where: { boutiqueId } });
        await tx.inventory.create({
          data: {
            id,
            boutiqueId,
            numero: `INV-${String(count + 1).padStart(3, '0')}`,
            note: input.note,
            statut: 'VALIDE',
            creeParId: input.userId,
            valideParId: input.userId,
            valideLe: input.now,
          },
        });
        await tx.inventoryItem.createMany({
          data: input.lines.map((line) => ({
            id: randomUUID(),
            inventoryId: id,
            productId: line.productId,
            quantiteComptee: line.quantiteComptee,
            compteLe: line.compteLe,
          })),
        });
        const items = await tx.inventoryItem.findMany({
          where: { inventoryId: id },
          orderBy: { productId: 'asc' },
        });
        await applyCounts(tx, this.ledger, boutiqueId, id, items, input);
      },
      { maxWait: 10_000, timeout: VALIDATE_TIMEOUT_MS },
    );
  }

  abandon(boutiqueId: string, id: string): Promise<EditOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const gate = await this.openGate(tx, boutiqueId, id);
      if (gate !== null) {
        return gate;
      }
      await tx.inventory.update({
        where: { id },
        data: { statut: 'ABANDONNE' },
      });
      return { kind: 'ok' } as const;
    });
  }

  /**
   * Verrouille la session : une validation et une modification simultanées passent
   * l'une après l'autre. `null` : la session est ouverte, on peut continuer.
   */
  private async openGate(
    tx: Prisma.TransactionClient,
    boutiqueId: string,
    id: string,
  ): Promise<{ kind: 'notFound' } | { kind: 'closed' } | null> {
    const rows = await tx.$queryRaw<{ statut: InventoryStatusValue }[]>`
      SELECT "statut"::text AS "statut" FROM "inventories"
      WHERE "id" = ${id}::uuid AND "boutique_id" = ${boutiqueId}::uuid
      FOR UPDATE`;
    const row = rows[0];
    if (row === undefined) {
      return { kind: 'notFound' };
    }
    return row.statut === 'EN_COURS' ? null : { kind: 'closed' };
  }

  /** Ajoute les noms, le nombre de produits comptés et, une fois validée, les écarts. */
  private async toRows(
    boutiqueId: string,
    records: InventoryRecord[],
  ): Promise<InventoryRow[]> {
    const ids = records.map((record) => record.id);
    const validated = records
      .filter((record) => record.statut === 'VALIDE')
      .map((record) => record.id);
    const userIds = [
      ...new Set(
        records.flatMap((record) =>
          record.valideParId === null
            ? [record.creeParId]
            : [record.creeParId, record.valideParId],
        ),
      ),
    ];
    const [counts, gaps, users] = await Promise.all([
      this.prisma.inventoryItem.groupBy({
        by: ['inventoryId'],
        where: { inventoryId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.inventoryItem.groupBy({
        by: ['inventoryId'],
        where: { inventoryId: { in: validated }, ecart: { not: 0 } },
        _count: { _all: true },
        _sum: { valeurEcart: true },
      }),
      this.prisma.user.findMany({
        where: { boutiqueId, id: { in: userIds } },
        select: { id: true, nom: true },
      }),
    ]);
    const countById = new Map(
      counts.map((c) => [c.inventoryId, c._count._all]),
    );
    const gapById = new Map(gaps.map((g) => [g.inventoryId, g]));
    const nameById = new Map(users.map((user) => [user.id, user.nom]));

    return records.map((record) => {
      const isValidated = record.statut === 'VALIDE';
      const gap = gapById.get(record.id);
      return {
        id: record.id,
        numero: record.numero,
        statut: record.statut,
        note: record.note,
        creePar: nameById.get(record.creeParId) ?? '—',
        validePar:
          record.valideParId === null
            ? null
            : (nameById.get(record.valideParId) ?? '—'),
        produits: countById.get(record.id) ?? 0,
        ecarts: isValidated ? (gap?._count._all ?? 0) : null,
        valeurEcart: isValidated ? (gap?._sum.valeurEcart ?? 0n) : null,
        createdAt: record.createdAt,
        valideLe: record.valideLe,
      };
    });
  }
}
