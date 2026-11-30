import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ProductLabelsController } from './product-labels.controller';

describe('ProductLabelsController — permissions', () => {
  it("l'impression des étiquettes est réservée à l'admin (products.write)", () => {
    const permission = new Reflector().get<string | undefined>(
      PERMISSION_KEY,
      ProductLabelsController.prototype.labelsPdf,
    );

    expect(permission).toBe('products.write');
  });
});
