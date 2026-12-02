import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { StockOperationsController } from './stock-operations.controller';

function permissionOf(
  method: keyof StockOperationsController,
): string | undefined {
  return new Reflector().get<string | undefined>(
    PERMISSION_KEY,
    StockOperationsController.prototype[method],
  );
}

describe('StockOperationsController — permissions', () => {
  it('une sortie et une correction exigent stock.adjust', () => {
    expect(permissionOf('exit')).toBe('stock.adjust');
    expect(permissionOf('correct')).toBe('stock.adjust');
  });

  it('l’admin ajuste le stock, le vendeur non', () => {
    expect(hasPermission('ADMIN', 'stock.adjust')).toBe(true);
    expect(hasPermission('VENDEUR', 'stock.adjust')).toBe(false);
  });
});
