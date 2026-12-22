import type { User } from '@prisma/client';
import { permissionsOf } from '../../common/access/permission-catalog';
import type { SessionUserDto } from './dto/auth-response.dto';
import type { IAuthRepository } from './repositories/auth-repository.interface';

export function toSessionUser(
  user: User,
  deviceId: string | null,
  deviceCode: string | null = null,
): SessionUserDto {
  return {
    id: user.id,
    nom: user.nom,
    identifiant: user.identifiant,
    telephone: user.telephone,
    photoUrl: user.photoUrl,
    role: user.role,
    boutiqueId: user.boutiqueId,
    deviceId,
    deviceCode,
    mustChangePassword: user.doitChangerMdp,
    permissions: permissionsOf(user.role),
  };
}

/** Comme `toSessionUser`, en retrouvant le code de l'appareil de la session. */
export async function sessionUserOf(
  repository: IAuthRepository,
  user: User,
  deviceId: string | null,
): Promise<SessionUserDto> {
  const device =
    deviceId === null ? null : await repository.findDevice(deviceId);
  return toSessionUser(user, deviceId, device?.code ?? null);
}
