import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { QuickAddController } from './quick-add.controller';

function permissionOf(method: keyof QuickAddController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    QuickAddController.prototype[method],
  );
}

describe('QuickAddController — permissions', () => {
  it('chaque route exige sa permission', () => {
    expect(permissionOf('createProduct')).toBe('products.quick-create');
    expect(permissionOf('addStock')).toBe('stock.quick-add');
    expect(permissionOf('toComplete')).toBe('products.write');
    expect(permissionOf('seen')).toBe('products.write');
  });

  it('le patron et le vendeur ajoutent un produit et du stock', () => {
    for (const role of ['ADMIN', 'VENDEUR'] as const) {
      expect(hasPermission(role, 'products.quick-create')).toBe(true);
      expect(hasPermission(role, 'stock.quick-add')).toBe(true);
    }
  });

  it('aucune permission existante du vendeur n’est élargie', () => {
    for (const refused of [
      'stock.read',
      'products.write',
      'products.read-cost',
      'purchases.manage',
      'stock.adjust',
      'stock.reverse',
      'suppliers.manage',
    ] as const) {
      expect(hasPermission('VENDEUR', refused)).toBe(false);
    }
  });

  it('la liste « À compléter » est réservée au patron', () => {
    expect(hasPermission('VENDEUR', 'products.write')).toBe(false);
    expect(hasPermission('ADMIN', 'products.write')).toBe(true);
  });
});
