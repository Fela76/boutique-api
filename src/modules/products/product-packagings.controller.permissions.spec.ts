import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ProductPackagingsController } from './product-packagings.controller';

function permissionOf(
  method: keyof ProductPackagingsController,
): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    ProductPackagingsController.prototype[method],
  );
}

describe('ProductPackagingsController — permissions', () => {
  it('la lecture exige products.read', () => {
    expect(permissionOf('list')).toBe('products.read');
  });

  it("le remplacement de la liste exige products.write (l'admin seul)", () => {
    expect(permissionOf('replace')).toBe('products.write');
  });
});
