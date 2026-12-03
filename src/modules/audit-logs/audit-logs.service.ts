import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import type { AuditLogDto, ListAuditLogsQueryDto } from './dto/audit-log.dto';
import {
  AUDIT_LOGS_REPOSITORY,
  type IAuditLogsRepository,
} from './repositories/audit-logs-repository.interface';

/**
 * Le journal d'audit en lecture (D-04) : qui a fait quoi, quand, sur quel appareil, avec l'avant et
 * l'après. Il s'écrit dans la transaction de chaque opération sensible (`recordAudit`) ; on ne peut
 * ni le modifier ni l'effacer depuis l'API.
 */
@Injectable()
export class AuditLogsService {
  constructor(
    @Inject(AUDIT_LOGS_REPOSITORY)
    private readonly repository: IAuditLogsRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListAuditLogsQueryDto,
  ): Promise<PaginatedResult<AuditLogDto>> {
    if (
      query.from !== undefined &&
      query.to !== undefined &&
      query.from > query.to
    ) {
      throw new BadRequestException(
        'La date de début est après la date de fin.',
      );
    }
    const { items, total } = await this.repository.list(
      current.boutiqueId,
      {
        ...(query.from !== undefined
          ? { from: new Date(`${query.from}T00:00:00.000Z`) }
          : {}),
        ...(query.to !== undefined
          ? { to: new Date(`${query.to}T23:59:59.999Z`) }
          : {}),
        ...(query.action !== undefined ? { action: query.action } : {}),
        ...(query.entityType !== undefined
          ? { entityType: query.entityType }
          : {}),
        ...(query.entityId !== undefined ? { entityId: query.entityId } : {}),
        ...(query.userId !== undefined ? { userId: query.userId } : {}),
      },
      { skip: query.skip, take: query.limit },
      query.sortOrder,
    );
    return new PaginatedResult({
      items: items.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        auteur: row.auteur,
        appareil: row.appareil,
        avant: row.avant,
        apres: row.apres,
      })),
      total,
      page: query.page,
      limit: query.limit,
    });
  }
}
