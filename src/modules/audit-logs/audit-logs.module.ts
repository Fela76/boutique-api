import { Module } from '@nestjs/common';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';
import { AUDIT_LOGS_REPOSITORY } from './repositories/audit-logs-repository.interface';
import { PrismaAuditLogsRepository } from './repositories/prisma-audit-logs.repository';

/**
 * Journal d'audit (D-04). Les traces s'écrivent dans la transaction de l'opération par
 * `recordAudit` (`audit-log.ts`) : vente, annulation, correction et sortie de stock, changement de
 * prix, création de compte, annulation de dépense, remboursement de dette. Ce module les lit.
 */
@Module({
  controllers: [AuditLogsController],
  providers: [
    AuditLogsService,
    { provide: AUDIT_LOGS_REPOSITORY, useClass: PrismaAuditLogsRepository },
  ],
})
export class AuditLogsModule {}
