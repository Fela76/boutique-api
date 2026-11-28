import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Device } from '@prisma/client';
import type { AuthenticatedUser } from '../../types/auth';
import { nextDeviceCode } from './device-code';
import type {
  CreateDeviceDto,
  DeviceResponseDto,
  UpdateDeviceDto,
} from './dto/device.dto';
import {
  DEVICES_REPOSITORY,
  type DeviceChanges,
  type IDevicesRepository,
} from './repositories/devices-repository.interface';

@Injectable()
export class DevicesService {
  constructor(
    @Inject(DEVICES_REPOSITORY) private readonly repository: IDevicesRepository,
  ) {}

  async list(current: AuthenticatedUser): Promise<DeviceResponseDto[]> {
    const devices = await this.repository.list(current.boutiqueId);
    return devices.map(toResponse);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateDeviceDto,
  ): Promise<DeviceResponseDto> {
    const codes = await this.repository.listCodes(current.boutiqueId);
    const device = await this.repository.create(
      current.boutiqueId,
      nextDeviceCode(codes),
      dto.nom.trim(),
    );
    return toResponse(device);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateDeviceDto,
  ): Promise<DeviceResponseDto> {
    const changes: DeviceChanges = {
      ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    };
    const device = await this.repository.update(
      id,
      current.boutiqueId,
      changes,
    );
    if (device === null) {
      throw new NotFoundException('Appareil introuvable.');
    }
    return toResponse(device);
  }
}

function toResponse(device: Device): DeviceResponseDto {
  return {
    id: device.id,
    code: device.code,
    nom: device.nom,
    actif: device.actif,
    dernierSyncAt: device.dernierSyncAt?.toISOString() ?? null,
  };
}
