import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { InventoriesController } from './inventories.controller';

function permissionOf(method: keyof InventoriesController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    InventoriesController.prototype[method],
  );
}

describe('InventoriesController — permissions', () => {
  it('chaque route exige inventories.manage', () => {
    for (const method of [
      'list',
      'create',
      'get',
      'setCount',
      'removeCount',
      'validate',
      'abandon',
    ] as const) {
      expect(permissionOf(method)).toBe('inventories.manage');
    }
  });

  it('l’admin fait l’inventaire, le vendeur non', () => {
    expect(hasPermission('ADMIN', 'inventories.manage')).toBe(true);
    expect(hasPermission('VENDEUR', 'inventories.manage')).toBe(false);
  });
});
