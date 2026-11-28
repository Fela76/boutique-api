import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { CategoriesController } from './categories.controller';

function permissionOf(method: keyof CategoriesController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    CategoriesController.prototype[method],
  );
}

describe('CategoriesController — permissions', () => {
  it('la lecture exige categories.read', () => {
    expect(permissionOf('list')).toBe('categories.read');
  });

  it("l'écriture exige categories.write", () => {
    expect(permissionOf('create')).toBe('categories.write');
    expect(permissionOf('update')).toBe('categories.write');
  });

  it('le vendeur lit les catégories mais ne les modifie pas', () => {
    expect(hasPermission('VENDEUR', 'categories.read')).toBe(true);
    expect(hasPermission('VENDEUR', 'categories.write')).toBe(false);
    expect(hasPermission('ADMIN', 'categories.write')).toBe(true);
  });
});
