import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { SuppliersController } from './suppliers.controller';

function permissionOf(method: keyof SuppliersController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    SuppliersController.prototype[method],
  );
}

describe('SuppliersController — permissions', () => {
  it('chaque route exige suppliers.manage', () => {
    for (const method of [
      'list',
      'summary',
      'get',
      'create',
      'update',
    ] as const) {
      expect(permissionOf(method)).toBe('suppliers.manage');
    }
  });

  it('l’admin gère les fournisseurs, le vendeur non', () => {
    expect(hasPermission('ADMIN', 'suppliers.manage')).toBe(true);
    expect(hasPermission('VENDEUR', 'suppliers.manage')).toBe(false);
  });
});
