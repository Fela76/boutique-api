import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { StockMovementsController } from './stock-movements.controller';

function permissionOf(
  method: keyof StockMovementsController,
): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    StockMovementsController.prototype[method],
  );
}

describe('StockMovementsController — permissions', () => {
  it('la lecture exige stock.read', () => {
    expect(permissionOf('list')).toBe('stock.read');
    expect(permissionOf('get')).toBe('stock.read');
  });

  it('l’annulation exige stock.reverse', () => {
    expect(permissionOf('reverse')).toBe('stock.reverse');
  });

  it('l’admin lit et annule, le vendeur ni l’un ni l’autre', () => {
    expect(hasPermission('ADMIN', 'stock.read')).toBe(true);
    expect(hasPermission('ADMIN', 'stock.reverse')).toBe(true);
    expect(hasPermission('VENDEUR', 'stock.read')).toBe(false);
    expect(hasPermission('VENDEUR', 'stock.reverse')).toBe(false);
  });
});
