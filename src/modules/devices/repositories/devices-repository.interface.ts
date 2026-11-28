import type { Device } from '@prisma/client';

export const DEVICES_REPOSITORY = Symbol('DEVICES_REPOSITORY');

export interface DeviceChanges {
  nom?: string;
  actif?: boolean;
}

export interface IDevicesRepository {
  list(boutiqueId: string): Promise<Device[]>;
  listCodes(boutiqueId: string): Promise<string[]>;
  create(boutiqueId: string, code: string, nom: string): Promise<Device>;
  update(
    id: string,
    boutiqueId: string,
    changes: DeviceChanges,
  ): Promise<Device | null>;
}
