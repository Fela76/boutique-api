import { Injectable } from '@nestjs/common';
import { Prisma, type Device } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  DeviceChanges,
  IDevicesRepository,
} from './devices-repository.interface';

@Injectable()
export class PrismaDevicesRepository implements IDevicesRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(boutiqueId: string): Promise<Device[]> {
    return this.prisma.device.findMany({
      where: { boutiqueId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listCodes(boutiqueId: string): Promise<string[]> {
    const rows = await this.prisma.device.findMany({
      where: { boutiqueId },
      select: { code: true },
    });
    return rows.map((row) => row.code);
  }

  create(boutiqueId: string, code: string, nom: string): Promise<Device> {
    return this.prisma.device.create({ data: { boutiqueId, code, nom } });
  }

  findByInstallation(
    boutiqueId: string,
    installationId: string,
  ): Promise<Device | null> {
    return this.prisma.device.findFirst({
      where: { boutiqueId, installationId },
    });
  }

  async markSeen(id: string, at: Date): Promise<void> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- id d'un appareil déjà résolu pour sa boutique
    await this.prisma.device.update({
      where: { id },
      data: { dernierSyncAt: at },
    });
  }

  countActive(boutiqueId: string): Promise<number> {
    return this.prisma.device.count({ where: { boutiqueId, actif: true } });
  }

  async createForInstallation(
    boutiqueId: string,
    code: string,
    nom: string,
    installationId: string,
  ): Promise<Device | null> {
    try {
      return await this.prisma.device.create({
        data: { boutiqueId, code, nom, installationId },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Modifie l'appareil. Retirer un appareil coupe aussitôt toutes ses sessions ; le réactiver
   * efface la date de retrait (ses anciens numéros de reçu restent les siens).
   */
  async update(
    id: string,
    boutiqueId: string,
    changes: DeviceChanges,
  ): Promise<Device | null> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.device.updateMany({
        where: { id, boutiqueId },
        data: {
          ...changes,
          ...(changes.actif === false ? { revoqueLe: now } : {}),
          ...(changes.actif === true ? { revoqueLe: null } : {}),
        },
      });
      if (count !== 1) {
        return null;
      }
      if (changes.actif === false) {
        await tx.userSession.updateMany({
          where: { deviceId: id, revoqueAt: null },
          data: { revoqueAt: now },
        });
      }
      return tx.device.findFirst({ where: { id, boutiqueId } });
    });
  }
}
