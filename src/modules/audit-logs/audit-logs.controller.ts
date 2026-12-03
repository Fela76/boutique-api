import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogDto, ListAuditLogsQueryDto } from './dto/audit-log.dto';

@ApiTags('audit-logs')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  @Get()
  @RequirePermission('reports.read')
  @ApiOkResponse({
    type: AuditLogDto,
    isArray: true,
    description:
      'Le journal d’audit, le plus récent d’abord : qui a fait quoi, quand, sur quel appareil, avec l’état avant et après. Filtres : période, action, objet, auteur. Lecture seule, admin seulement.',
  })
  @ApiBadRequestResponse({
    description: 'Date mal écrite ou période à l’envers.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<PaginatedResult<AuditLogDto>> {
    return this.auditLogs.list(user, query);
  }
}
