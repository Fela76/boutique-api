import { randomUUID } from 'node:crypto';
import { recordAudit } from '../../audit-logs/audit-log';
import type { PrismaService } from '../../../prisma/prisma.service';
import type { PurchaseReplacement } from './purchases-repository.interface';

/** Remplace l'en-tête et toutes les lignes d'un achat pas encore reçu, en une transaction. */
export function replacePurchase(
  prisma: PrismaService,
  boutiqueId: string,
  id: string,
  input: PurchaseReplacement,
): Promise<void> {
  return prisma.$transaction(async (tx) => {
    const lines = input.lignes.map((line) => ({
      ...line,
      id: line.id ?? randomUUID(),
    }));
    await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
    await tx.purchaseItem.createMany({
      data: lines.map((line) => ({
        id: line.id,
        purchaseId: id,
        productId: line.productId,
        packagingId: line.packagingId,
        nbConditionnements: line.nbConditionnements,
        quantiteBaseParCond: line.quantiteBaseParCond,
        quantite: line.quantite,
        coutTotal: line.coutTotal,
        coutUnitaire: line.coutUnitaire,
      })),
    });
    await tx.purchase.updateMany({
      where: { id, boutiqueId },
      data: {
        supplierId: input.supplierId,
        fournisseurLibre: input.fournisseurLibre,
        notes: input.notes,
        totalMarchandise: input.totalMarchandise,
        ...(input.date !== null
          ? { date: new Date(`${input.date}T00:00:00Z`) }
          : {}),
      },
    });
    await recordAudit(tx, {
      boutiqueId,
      userId: input.userId,
      deviceId: input.deviceId,
      action: 'purchase.update',
      entityType: 'purchase',
      entityId: id,
      apres: { lignes: lines.length, total: String(input.totalMarchandise) },
    });
  });
}
