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
  findByInstallation(
    boutiqueId: string,
    installationId: string,
  ): Promise<Device | null>;
  /** Nombre d'appareils actifs : les appareils retirés ne comptent pas dans la limite. */
  countActive(boutiqueId: string): Promise<number>;
  /**
   * Enregistre le navigateur d'une installation. `null` si une autre requête vient de prendre
   * le même code ou la même installation : l'appelant relit puis réessaie.
   */
  createForInstallation(
    boutiqueId: string,
    code: string,
    nom: string,
    installationId: string,
  ): Promise<Device | null>;
  /** Note que l'appareil vient de se connecter (affiché « vu il y a… » dans Réglages > Appareils). */
  markSeen(id: string, at: Date): Promise<void>;
  update(
    id: string,
    boutiqueId: string,
    changes: DeviceChanges,
  ): Promise<Device | null>;
}
