import type { Prisma } from '@prisma/client';

/** Une trace du journal d'audit : qui, quoi, sur quel objet, avant et après. */
export interface AuditEntry {
  boutiqueId: string;
  /** Qui l'a fait ; `null` pour une opération du système. */
  userId: string | null;
  /** Sur quel appareil, quand on le sait. */
  deviceId?: string | null;
  /** `sale.create`, `sale.cancel`, `stock.correction`, `product.price`, `user.create`… */
  action: string;
  entityType: string;
  entityId: string;
  avant?: Prisma.InputJsonValue;
  apres?: Prisma.InputJsonValue;
}

/**
 * Écrit une ligne du journal dans la transaction de l'opération : si l'opération échoue, la trace
 * n'existe pas ; si l'opération réussit, la trace existe. Jamais modifiée ni supprimée (RG-03).
 */
export async function recordAudit(
  tx: Prisma.TransactionClient,
  entry: AuditEntry,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      boutiqueId: entry.boutiqueId,
      userId: entry.userId,
      deviceId: entry.deviceId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      ...(entry.avant !== undefined ? { avant: entry.avant } : {}),
      ...(entry.apres !== undefined ? { apres: entry.apres } : {}),
    },
  });
}
