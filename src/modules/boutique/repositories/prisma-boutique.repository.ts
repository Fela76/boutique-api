import { Injectable } from '@nestjs/common';
import type { Boutique } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import { diffBoutique } from '../boutique-audit';
import type {
  BoutiqueActor,
  BoutiqueChanges,
  IBoutiqueRepository,
} from './boutique-repository.interface';

@Injectable()
export class PrismaBoutiqueRepository implements IBoutiqueRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(boutiqueId: string): Promise<Boutique | null> {
    return this.prisma.boutique.findUnique({ where: { id: boutiqueId } });
  }

  update(
    boutiqueId: string,
    changes: BoutiqueChanges,
    actor: BoutiqueActor,
  ): Promise<Boutique> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.boutique.findUniqueOrThrow({
        where: { id: boutiqueId },
      });
      const diff = diffBoutique({ ...current }, changes);
      if (diff === null) return current;
      const updated = await tx.boutique.update({
        where: { id: boutiqueId },
        data: changes,
      });
      await recordAudit(tx, {
        boutiqueId,
        userId: actor.userId,
        deviceId: actor.deviceId,
        action: 'boutique.update',
        entityType: 'boutique',
        entityId: boutiqueId,
        avant: diff.avant,
        apres: diff.apres,
      });
      return updated;
    });
  }
}
