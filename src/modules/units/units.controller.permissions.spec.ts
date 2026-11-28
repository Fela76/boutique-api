import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { UnitsController } from './units.controller';

function permissionOf(method: keyof UnitsController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    UnitsController.prototype[method],
  );
}

describe('UnitsController — permissions', () => {
  it('la lecture exige units.read', () => {
    expect(permissionOf('list')).toBe('units.read');
  });

  it("l'écriture exige units.write", () => {
    expect(permissionOf('create')).toBe('units.write');
    expect(permissionOf('update')).toBe('units.write');
  });

  it('le vendeur lit les unités mais ne les modifie pas', () => {
    expect(hasPermission('VENDEUR', 'units.read')).toBe(true);
    expect(hasPermission('VENDEUR', 'units.write')).toBe(false);
    expect(hasPermission('ADMIN', 'units.write')).toBe(true);
  });
});
