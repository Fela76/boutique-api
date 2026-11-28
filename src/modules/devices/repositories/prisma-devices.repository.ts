import { Injectable } from '@nestjs/common';
import type { Device } from '@prisma/client';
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

  async update(
    id: string,
    boutiqueId: string,
    changes: DeviceChanges,
  ): Promise<Device | null> {
    const { count } = await this.prisma.device.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    if (count !== 1) {
      return null;
    }
    return this.prisma.device.findFirst({ where: { id, boutiqueId } });
  }
}
