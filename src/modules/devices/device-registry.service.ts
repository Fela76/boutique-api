import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Device } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { nextDeviceCode } from './device-code';
import {
  DEVICES_REPOSITORY,
  type IDevicesRepository,
} from './repositories/devices-repository.interface';

/** Au-delà, un navigateur inconnu n'est plus enregistré tout seul : l'administrateur retire d'abord les appareils inutiles. */
export const MAX_ACTIVE_DEVICES = 20;
const REGISTER_ATTEMPTS = 5;

/**
 * Relie chaque navigateur installé à une fiche appareil. L'application tire un identifiant
 * d'installation au hasard, le garde et l'envoie à chaque connexion : l'API retrouve la fiche, ou la
 * crée avec le code suivant (A1, A2…). L'administrateur la renomme ou la retire ensuite.
 */
@Injectable()
export class DeviceRegistryService {
  constructor(
    @Inject(DEVICES_REPOSITORY) private readonly repository: IDevicesRepository,
  ) {}

  /** L'appareil de cette installation, créé s'il est nouveau ; refuse un appareil retiré. */
  async resolve(
    boutiqueId: string,
    installationId: string,
    userNom: string,
    now: Date = new Date(),
  ): Promise<Device> {
    const device =
      (await this.repository.findByInstallation(boutiqueId, installationId)) ??
      (await this.register(boutiqueId, installationId, userNom));
    if (!device.actif) {
      throw new AppException({
        code: ErrorCode.DEVICE_REVOKED,
        status: HttpStatus.FORBIDDEN,
        message: `Cet appareil (${device.nom}) a été retiré par l'administrateur. Demandez-lui de le réactiver dans Réglages > Appareils.`,
      });
    }
    await this.repository.markSeen(device.id, now);
    return { ...device, dernierSyncAt: now };
  }

  private async register(
    boutiqueId: string,
    installationId: string,
    userNom: string,
  ): Promise<Device> {
    for (let attempt = 0; attempt < REGISTER_ATTEMPTS; attempt += 1) {
      if (
        (await this.repository.countActive(boutiqueId)) >= MAX_ACTIVE_DEVICES
      ) {
        throw new AppException({
          code: ErrorCode.DEVICE_LIMIT_REACHED,
          status: HttpStatus.CONFLICT,
          message: `Cette boutique a déjà ${String(MAX_ACTIVE_DEVICES)} appareils actifs. Demandez à l'administrateur d'en retirer dans Réglages > Appareils.`,
          details: { max: MAX_ACTIVE_DEVICES },
        });
      }
      const codes = await this.repository.listCodes(boutiqueId);
      const created = await this.repository.createForInstallation(
        boutiqueId,
        nextDeviceCode(codes),
        `Téléphone de ${userNom}`.slice(0, 60),
        installationId,
      );
      if (created !== null) return created;
      // Une autre requête a pris le même code, ou déjà enregistré cette installation.
      const same = await this.repository.findByInstallation(
        boutiqueId,
        installationId,
      );
      if (same !== null) return same;
    }
    throw new AppException({
      code: ErrorCode.DEVICE_LIMIT_REACHED,
      status: HttpStatus.CONFLICT,
      message:
        "L'appareil n'a pas pu être enregistré. Réessayez dans un instant.",
    });
  }
}
