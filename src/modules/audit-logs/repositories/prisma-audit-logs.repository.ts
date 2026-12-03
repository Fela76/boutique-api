import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  AuditLogFilters,
  AuditLogRow,
  IAuditLogsRepository,
} from './audit-logs-repository.interface';

function filterOf(filters: AuditLogFilters): Prisma.AuditLogWhereInput {
  return {
    ...(filters.from !== undefined || filters.to !== undefined
      ? {
          createdAt: {
            ...(filters.from !== undefined ? { gte: filters.from } : {}),
            ...(filters.to !== undefined ? { lte: filters.to } : {}),
          },
        }
      : {}),
    ...(filters.action !== undefined ? { action: filters.action } : {}),
    ...(filters.entityType !== undefined
      ? { entityType: filters.entityType }
      : {}),
    ...(filters.entityId !== undefined ? { entityId: filters.entityId } : {}),
    ...(filters.userId !== undefined ? { userId: filters.userId } : {}),
  };
}

const asObject = (
  value: Prisma.JsonValue | null,
): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value
    : null;

@Injectable()
export class PrismaAuditLogsRepository implements IAuditLogsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: AuditLogFilters,
    page: { skip: number; take: number },
    order: 'asc' | 'desc',
  ): Promise<{ items: AuditLogRow[]; total: number }> {
    const filter = filterOf(filters);
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { boutiqueId, AND: [filter] },
        orderBy: [{ createdAt: order }, { id: 'asc' }],
        skip: page.skip,
        take: page.take,
      }),
      this.prisma.auditLog.count({ where: { boutiqueId, AND: [filter] } }),
    ]);
    const userIds = [
      ...new Set(rows.flatMap((r) => (r.userId === null ? [] : [r.userId]))),
    ];
    const deviceIds = [
      ...new Set(
        rows.flatMap((r) => (r.deviceId === null ? [] : [r.deviceId])),
      ),
    ];
    const [users, devices] = await Promise.all([
      this.prisma.user.findMany({
        where: { boutiqueId, id: { in: userIds } },
        select: { id: true, nom: true },
      }),
      this.prisma.device.findMany({
        where: { boutiqueId, id: { in: deviceIds } },
        select: { id: true, code: true },
      }),
    ]);
    const names = new Map(users.map((u) => [u.id, u.nom]));
    const codes = new Map(devices.map((d) => [d.id, d.code]));
    return {
      items: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        auteur: r.userId === null ? null : (names.get(r.userId) ?? null),
        appareil: r.deviceId === null ? null : (codes.get(r.deviceId) ?? null),
        avant: asObject(r.avant),
        apres: asObject(r.apres),
      })),
      total,
    };
  }
}
