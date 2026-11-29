import { Module } from '@nestjs/common';
import { ProductPackagingsController } from './product-packagings.controller';
import { ProductPackagingsService } from './product-packagings.service';
import { PACKAGINGS_REPOSITORY } from './repositories/packagings-repository.interface';
import { PrismaPackagingsRepository } from './repositories/prisma-packagings.repository';
import { PrismaProductsRepository } from './repositories/prisma-products.repository';
import { PRODUCTS_REPOSITORY } from './repositories/products-repository.interface';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

/**
 * Produits (C-03) et conditionnements (C-04). Stories PRD-01, PRD-02, PRD-05,
 * PRD-06, PRD-08, PRD-09 ; règles RG-15, RG-17, RG-21. Les codes internes,
 * étiquettes et l'import (C-06) viennent ensuite : `ean13.ts` et
 * `packaging.ts` sont déjà prêts et testés.
 * Les coûts (prix d'achat, coût de revient) n'apparaissent dans la réponse
 * que pour `products.read-cost`.
 */
@Module({
  controllers: [ProductsController, ProductPackagingsController],
  providers: [
    ProductsService,
    ProductPackagingsService,
    { provide: PRODUCTS_REPOSITORY, useClass: PrismaProductsRepository },
    { provide: PACKAGINGS_REPOSITORY, useClass: PrismaPackagingsRepository },
  ],
})
export class ProductsModule {}
