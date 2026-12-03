export const AUDIT_LOGS_REPOSITORY = Symbol('AUDIT_LOGS_REPOSITORY');

export interface AuditLogRow {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string;
  auteur: string | null;
  appareil: string | null;
  avant: Record<string, unknown> | null;
  apres: Record<string, unknown> | null;
}

export interface AuditLogFilters {
  from?: Date;
  to?: Date;
  action?: string;
  entityType?: string;
  entityId?: string;
  userId?: string;
}

export interface IAuditLogsRepository {
  list(
    boutiqueId: string,
    filters: AuditLogFilters,
    page: { skip: number; take: number },
    order: 'asc' | 'desc',
  ): Promise<{ items: AuditLogRow[]; total: number }>;
}
