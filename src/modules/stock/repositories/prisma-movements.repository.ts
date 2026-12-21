import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { StockLedger } from '../stock-ledger';
import { undoPurchaseReception } from '../../purchases/repositories/reception-reversal';
import { isReversible } from '../stock-rules';
import type {
  IMovementsRepository,
  MovementFilters,
  MovementRow,
  ReverseInput,
  ReverseOutcome,
} from './movements-repository.interface';

const INCLUDE = {
  product: {
    select: {
      id: true,
      nom: true,
      unit: { select: { nom: true, decimale: true } },
    },
  },
  annulePar: { select: { id: true } },
} satisfies Prisma.StockMovementInclude;

type MovementWithRelations = Prisma.StockMovementGetPayload<{
  include: typeof INCLUDE;
}>;

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PrismaMovementsRepository implements IMovementsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  async list(
    boutiqueId: string,
    filters: MovementFilters,
  ): Promise<{ items: MovementRow[]; total: number }> {
    const search = filters.search?.trim();
    const where: Prisma.StockMovementWhereInput = {
      boutiqueId,
      ...(filters.productId !== undefined
        ? { productId: filters.productId }
        : {}),
      ...(filters.type !== undefined ? { type: filters.type } : {}),
      ...(filters.userId !== undefined ? { userId: filters.userId } : {}),
      ...(filters.from !== undefined || filters.to !== undefined
        ? {
            occurredAt: {
              ...(filters.from !== undefined ? { gte: filters.from } : {}),
              ...(filters.to !== undefined ? { lte: filters.to } : {}),
            },
          }
        : {}),
      ...(search !== undefined && search !== ''
        ? { product: { nom: { contains: search, mode: 'insensitive' } } }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      // eslint-disable-next-line boutique/require-boutique-id-filter -- `where` construit plus haut, il contient boutiqueId
      this.prisma.stockMovement.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ occurredAt: filters.sortOrder }, { id: 'asc' }],
        skip: filters.skip,
        take: filters.take,
      }),
      // eslint-disable-next-line boutique/require-boutique-id-filter -- même `where`, avec boutiqueId
      this.prisma.stockMovement.count({ where }),
    ]);
    return { items: await this.withPeople(boutiqueId, rows), total };
  }

  async findById(id: string, boutiqueId: string): Promise<MovementRow | null> {
    const row = await this.prisma.stockMovement.findFirst({
      where: { id, boutiqueId },
      include: INCLUDE,
    });
    if (row === null) {
      return null;
    }
    const [movement] = await this.withPeople(boutiqueId, [row]);
    return movement ?? null;
  }

  async reverse(
    boutiqueId: string,
    id: string,
    input: ReverseInput,
  ): Promise<ReverseOutcome> {
    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const original = await tx.stockMovement.findFirst({
          where: { id, boutiqueId },
          include: { annulePar: { select: { id: true } } },
        });
        if (original === null) {
          return { kind: 'notFound' } as const;
        }
        if (!isReversible(original.type)) {
          return { kind: 'notReversible', type: original.type } as const;
        }
        if (original.annulePar !== null) {
          return {
            kind: 'alreadyReversed',
            reversedById: original.annulePar.id,
          } as const;
        }
        const inverse = await this.ledger.record(tx, {
          boutiqueId,
          productId: original.productId,
          type: 'ANNULATION_MOUVEMENT',
          quantite: -toNumber(original.quantite),
          coutUnitaire: original.coutUnitaire,
          motif: 'AUTRE',
          precision: input.motif,
          refType: 'stock_movement',
          refId: original.id,
          annuleMouvementId: original.id,
          userId: input.userId,
          occurredAt: input.now,
          ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
        });
        if (
          original.type === 'RECEPTION' &&
          original.refType === 'purchase' &&
          original.refId !== null
        ) {
          await undoPurchaseReception(tx, {
            boutiqueId,
            purchaseId: original.refId,
            productId: original.productId,
            quantite: original.quantite,
            movementId: original.id,
          });
        }
        return { kind: 'created', id: inverse.id } as const;
      });
      if (outcome.kind !== 'created') {
        return outcome;
      }
      const movement = await this.findById(outcome.id, boutiqueId);
      if (movement === null) {
        return { kind: 'notFound' };
      }
      return { kind: 'reversed', movement };
    } catch (error) {
      // Deux annulations simultanées : la contrainte d'unicité en laisse passer une seule.
      if (isUniqueViolation(error)) {
        const original = await this.prisma.stockMovement.findFirst({
          where: { id, boutiqueId },
          include: { annulePar: { select: { id: true } } },
        });
        if (original?.annulePar != null) {
          return {
            kind: 'alreadyReversed',
            reversedById: original.annulePar.id,
          };
        }
      }
      throw error;
    }
  }

  /** Ajoute l'utilisateur et l'appareil (pas de relation Prisma sur ces deux colonnes). */
  private async withPeople(
    boutiqueId: string,
    rows: MovementWithRelations[],
  ): Promise<MovementRow[]> {
    const userIds = [...new Set(rows.map((row) => row.userId))];
    const deviceIds = [
      ...new Set(
        rows.flatMap((row) => (row.deviceId === null ? [] : [row.deviceId])),
      ),
    ];
    const [users, devices] = await Promise.all([
      this.prisma.user.findMany({
        where: { boutiqueId, id: { in: userIds } },
        select: { id: true, nom: true },
      }),
      this.prisma.device.findMany({
        where: { boutiqueId, id: { in: deviceIds } },
        select: { id: true, nom: true },
      }),
    ]);
    const userById = new Map(users.map((user) => [user.id, user]));
    const deviceById = new Map(devices.map((device) => [device.id, device]));
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      quantite: toNumber(row.quantite),
      stockAvant: toNumber(row.stockAvant),
      stockApres: toNumber(row.stockApres),
      coutUnitaire: row.coutUnitaire,
      motif: row.motif,
      precision: row.precision,
      refType: row.refType,
      refId: row.refId,
      annuleMouvementId: row.annuleMouvementId,
      annuleParId: row.annulePar?.id ?? null,
      supplierId: row.supplierId,
      occurredAt: row.occurredAt,
      product: row.product,
      user: userById.get(row.userId) ?? { id: row.userId, nom: '—' },
      device:
        row.deviceId === null ? null : (deviceById.get(row.deviceId) ?? null),
    }));
  }
}
