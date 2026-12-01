import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { StockController } from './stock.controller';

function permissionOf(method: keyof StockController): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    StockController.prototype[method],
  );
}

describe('StockController — permissions', () => {
  it('le stock et sa valeur exigent stock.read', () => {
    expect(permissionOf('list')).toBe('stock.read');
    expect(permissionOf('summary')).toBe('stock.read');
  });

  it('l’admin voit le stock, le vendeur non (la valeur est un coût)', () => {
    expect(hasPermission('ADMIN', 'stock.read')).toBe(true);
    expect(hasPermission('VENDEUR', 'stock.read')).toBe(false);
  });
});
