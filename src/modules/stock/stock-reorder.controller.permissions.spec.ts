import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { StockReorderController } from './stock-reorder.controller';

describe('StockReorderController — permissions', () => {
  it('« À commander » exige stock.read', () => {
    expect(
      new Reflector().get<string | undefined>(
        PERMISSION_KEY,
        StockReorderController.prototype.list,
      ),
    ).toBe('stock.read');
  });

  it('l’admin voit ce qu’il faut commander, le vendeur non (le coût y figure)', () => {
    expect(hasPermission('ADMIN', 'stock.read')).toBe(true);
    expect(hasPermission('VENDEUR', 'stock.read')).toBe(false);
  });
});
