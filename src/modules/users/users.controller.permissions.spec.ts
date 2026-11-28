import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { UsersController } from './users.controller';

describe('UsersController — permissions', () => {
  const permission = new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    UsersController,
  );

  it('exige users.manage sur tout le contrôleur', () => {
    expect(permission).toBe('users.manage');
  });

  it("réserve la gestion des comptes à l'admin", () => {
    expect(hasPermission('ADMIN', 'users.manage')).toBe(true);
    expect(hasPermission('VENDEUR', 'users.manage')).toBe(false);
  });
});
