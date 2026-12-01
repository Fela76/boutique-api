import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ProductsController } from './products.controller';

function permissionOf(method: keyof ProductsController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    ProductsController.prototype[method],
  );
}

describe('ProductsController — permissions', () => {
  it('la lecture exige products.read', () => {
    expect(permissionOf('list')).toBe('products.read');
    expect(permissionOf('get')).toBe('products.read');
    expect(permissionOf('findByBarcode')).toBe('products.read');
    expect(permissionOf('catalog')).toBe('products.read');
  });

  it("l'écriture exige products.write", () => {
    expect(permissionOf('create')).toBe('products.write');
    expect(permissionOf('update')).toBe('products.write');
  });

  it('le vendeur lit les produits, sans les coûts et sans écrire', () => {
    expect(hasPermission('VENDEUR', 'products.read')).toBe(true);
    expect(hasPermission('VENDEUR', 'products.read-cost')).toBe(false);
    expect(hasPermission('VENDEUR', 'products.write')).toBe(false);
  });

  it("l'admin voit les coûts et écrit", () => {
    expect(hasPermission('ADMIN', 'products.read-cost')).toBe(true);
    expect(hasPermission('ADMIN', 'products.write')).toBe(true);
  });
});
