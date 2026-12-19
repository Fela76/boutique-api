import type { User } from '@prisma/client';
import { permissionsOf } from '../../common/access/permission-catalog';
import type { SessionUserDto } from './dto/auth-response.dto';

export function toSessionUser(
  user: User,
  deviceId: string | null,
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
    mustChangePassword: user.doitChangerMdp,
    permissions: permissionsOf(user.role),
  };
}
