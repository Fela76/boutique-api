import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '../access/permission-catalog';

export const PERMISSION_KEY = 'requiredPermission';
export const ALLOW_PENDING_PASSWORD_KEY = 'allowPendingPassword';

/**
 * Permission exigée par une route, vérifiée par `PermissionGuard`.
 * Le type `PermissionKey` refuse à la compilation une clé absente du catalogue.
 */
export const RequirePermission = (
  permission: PermissionKey,
): ReturnType<typeof SetMetadata> => SetMetadata(PERMISSION_KEY, permission);

/**
 * Route utilisable même si l'utilisateur doit encore changer son mot de passe
 * provisoire (`me`, `change-password`, `logout`).
 */
export const AllowPendingPasswordChange = (): ReturnType<typeof SetMetadata> =>
  SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);
