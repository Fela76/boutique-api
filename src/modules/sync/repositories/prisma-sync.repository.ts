import { Injectable } from '@nestjs/common';
import { Prisma, type AnomalyType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  EditableKind,
  EditableRecord,
  ClaimInput,
  ISyncRepository,
  StoredOperation,
  StoredStatus,
  SyncUser,
} from './sync-repository.interface';
import { findEditableRecord } from './prisma-editable';

/** Marque d'une opération réservée mais pas encore terminée (`erreur` d'une ligne `A_VERIFIER`). */
const IN_PROGRESS = 'EN_COURS';

function toStored(row: {
  opId: string;
  statut: StoredStatus;
  erreur: string | null;
  recuAt: Date;
}): StoredOperation {
  const enCours = row.erreur === IN_PROGRESS;
  return {
    opId: row.opId,
    statut: row.statut,
    erreur: enCours ? null : row.erreur,
    enCours,
    recuAt: row.recuAt,
  };
}

@Injectable()
export class PrismaSyncRepository implements ISyncRepository {
  constructor(private readonly prisma: PrismaService) {}

  async claim(
    input: ClaimInput,
    staleBefore: Date,
  ): Promise<
    { kind: 'claimed' } | { kind: 'known'; operation: StoredOperation }
  > {
    try {
      await this.prisma.syncOperation.create({
        data: {
          opId: input.opId,
          boutiqueId: input.boutiqueId,
          deviceId: input.deviceId,
          userId: input.userId,
          type: input.type,
          entityId: input.entityId,
          payload: input.payload as Prisma.InputJsonValue,
          statut: 'A_VERIFIER',
          erreur: IN_PROGRESS,
          recuAt: input.now,
        },
      });
      return { kind: 'claimed' };
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      ) {
        throw error;
      }
    }
    const existing = await this.prisma.syncOperation.findFirst({
      where: { opId: input.opId, boutiqueId: input.boutiqueId },
    });
    if (existing === null) {
      // Un opId d'une autre boutique : jamais lisible d'ici.
      return {
        kind: 'known',
        operation: {
          opId: input.opId,
          statut: 'REJETEE',
          erreur: 'Identifiant d’opération déjà utilisé.',
          enCours: false,
          recuAt: input.now,
        },
      };
    }
    const stored = toStored(existing);
    if (stored.enCours && existing.recuAt < staleBefore) {
      // Réservée il y a longtemps et jamais terminée : le premier envoi a dû s'interrompre.
      const { count } = await this.prisma.syncOperation.updateMany({
        where: {
          opId: input.opId,
          boutiqueId: input.boutiqueId,
          erreur: IN_PROGRESS,
          recuAt: existing.recuAt,
        },
        data: { recuAt: input.now },
      });
      if (count > 0) {
        return { kind: 'claimed' };
      }
    }
    return { kind: 'known', operation: stored };
  }

  async finish(
    boutiqueId: string,
    opId: string,
    statut: StoredStatus,
    erreur: string | null,
  ): Promise<void> {
    await this.prisma.syncOperation.updateMany({
      where: { opId, boutiqueId },
      data: { statut, erreur },
    });
  }

  async release(boutiqueId: string, opId: string): Promise<void> {
    await this.prisma.syncOperation.deleteMany({
      where: { opId, boutiqueId, erreur: IN_PROGRESS },
    });
  }

  async findUser(boutiqueId: string, userId: string): Promise<SyncUser | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, boutiqueId },
      select: { id: true, role: true, actif: true },
    });
    return user;
  }

  async hasOpenAnomaly(
    boutiqueId: string,
    entityIds: string[],
  ): Promise<boolean> {
    const count = await this.prisma.anomaly.count({
      where: { boutiqueId, resolu: false, entityId: { in: entityIds } },
    });
    return count > 0;
  }

  findEditable(
    boutiqueId: string,
    kind: EditableKind,
    id: string,
  ): Promise<EditableRecord | null> {
    return findEditableRecord(this.prisma, boutiqueId, kind, id);
  }

  async findCreatedName(
    boutiqueId: string,
    type: 'unit.create' | 'category.create',
    entityId: string,
  ): Promise<string | null> {
    const operation = await this.prisma.syncOperation.findFirst({
      where: { boutiqueId, type, entityId },
      select: { payload: true },
    });
    const payload = operation?.payload;
    if (typeof payload !== 'object' || payload === null) return null;
    if (Array.isArray(payload)) return null;
    const nom = payload['nom'];
    return typeof nom === 'string' ? nom : null;
  }

  async addAnomaly(
    boutiqueId: string,
    anomaly: {
      type: string;
      entityType: string;
      entityId: string;
      message: string;
    },
  ): Promise<void> {
    await this.prisma.anomaly.create({
      data: {
        boutiqueId,
        type: anomaly.type as AnomalyType,
        entityType: anomaly.entityType,
        entityId: anomaly.entityId,
        message: anomaly.message,
      },
    });
  }

  async saleNumero(boutiqueId: string, saleId: string): Promise<string | null> {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, boutiqueId },
      select: { numero: true },
    });
    return sale?.numero ?? null;
  }

  async touchDevice(
    boutiqueId: string,
    deviceId: string,
    now: Date,
  ): Promise<void> {
    await this.prisma.device.updateMany({
      where: { id: deviceId, boutiqueId },
      data: { dernierSyncAt: now },
    });
  }
}
