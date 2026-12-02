import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { PurchasesController } from './purchases.controller';

function permissionOf(method: keyof PurchasesController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    PurchasesController.prototype[method],
  );
}

describe('PurchasesController — permissions', () => {
  it('chaque route exige purchases.manage', () => {
    for (const method of ['list', 'create', 'get'] as const) {
      expect(permissionOf(method)).toBe('purchases.manage');
    }
  });

  it('l’admin gère les achats, le vendeur non', () => {
    expect(hasPermission('ADMIN', 'purchases.manage')).toBe(true);
    expect(hasPermission('VENDEUR', 'purchases.manage')).toBe(false);
  });
});
