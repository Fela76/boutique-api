import type { Device } from '@prisma/client';
import type {
  DeviceChanges,
  IDevicesRepository,
} from '../repositories/devices-repository.interface';

/** Faux repository en mémoire (tests seulement) : les règles se testent sans base de données. */
export class InMemoryDevicesRepository implements IDevicesRepository {
  devices = new Map<string, Device>();
  private next = 1;

  list(boutiqueId: string): Promise<Device[]> {
    return Promise.resolve(
      [...this.devices.values()].filter((d) => d.boutiqueId === boutiqueId),
    );
  }
  listCodes(boutiqueId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.devices.values()]
        .filter((d) => d.boutiqueId === boutiqueId)
        .map((d) => d.code),
    );
  }
  create(boutiqueId: string, code: string, nom: string): Promise<Device> {
    return Promise.resolve(this.add(boutiqueId, code, nom, null));
  }
  findByInstallation(
    boutiqueId: string,
    installationId: string,
  ): Promise<Device | null> {
    return Promise.resolve(
      [...this.devices.values()].find(
        (d) =>
          d.boutiqueId === boutiqueId && d.installationId === installationId,
      ) ?? null,
    );
  }
  markSeen(id: string, at: Date): Promise<void> {
    const device = this.devices.get(id);
    if (device !== undefined)
      this.devices.set(id, { ...device, dernierSyncAt: at });
    return Promise.resolve();
  }
  countActive(boutiqueId: string): Promise<number> {
    return Promise.resolve(
      [...this.devices.values()].filter(
        (d) => d.boutiqueId === boutiqueId && d.actif,
      ).length,
    );
  }
  createForInstallation(
    boutiqueId: string,
    code: string,
    nom: string,
    installationId: string,
  ): Promise<Device | null> {
    const clash = [...this.devices.values()].some(
      (d) =>
        d.boutiqueId === boutiqueId &&
        (d.code === code || d.installationId === installationId),
    );
    return Promise.resolve(
      clash ? null : this.add(boutiqueId, code, nom, installationId),
    );
  }
  update(
    id: string,
    boutiqueId: string,
    changes: DeviceChanges,
  ): Promise<Device | null> {
    const device = this.devices.get(id);
    if (device === undefined || device.boutiqueId !== boutiqueId) {
      return Promise.resolve(null);
    }
    const updated: Device = {
      ...device,
      ...changes,
      revoqueLe:
        changes.actif === false
          ? new Date()
          : changes.actif === true
            ? null
            : device.revoqueLe,
    };
    this.devices.set(id, updated);
    return Promise.resolve(updated);
  }

  private add(
    boutiqueId: string,
    code: string,
    nom: string,
    installationId: string | null,
  ): Device {
    const now = new Date();
    const device: Device = {
      id: `0193a1f2-0000-7000-8000-0000000d${String(this.next).padStart(4, '0')}`,
      boutiqueId,
      code,
      nom,
      actif: true,
      revoqueLe: null,
      dernierSyncAt: null,
      installationId,
      createdAt: now,
      updatedAt: now,
    };
    this.next += 1;
    this.devices.set(device.id, device);
    return device;
  }
}
