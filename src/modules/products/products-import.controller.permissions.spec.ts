import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ProductsImportController } from './products-import.controller';

function permissionOf(
  method: keyof ProductsImportController,
): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    ProductsImportController.prototype[method],
  );
}

describe('ProductsImportController — permissions', () => {
  it("l'import et le modèle sont réservés à l'admin (products.write)", () => {
    expect(permissionOf('import')).toBe('products.write');
    expect(permissionOf('template')).toBe('products.write');
  });
});
