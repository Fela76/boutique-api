import { Module } from '@nestjs/common';
import { PrismaProductsRepository } from './repositories/prisma-products.repository';
import { PRODUCTS_REPOSITORY } from './repositories/products-repository.interface';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

/**
 * Produits (C-03). Stories PRD-01, PRD-02, PRD-05, PRD-06 ; règles RG-15, RG-17.
 * Les conditionnements (C-04) et les codes internes, étiquettes et import (C-06)
 * viennent ensuite : `ean13.ts` et `packaging.ts` sont déjà prêts et testés.
 * Les coûts (prix d'achat, coût de revient) n'apparaissent dans la réponse
 * que pour `products.read-cost`.
 */
@Module({
  controllers: [ProductsController],
  providers: [
    ProductsService,
    { provide: PRODUCTS_REPOSITORY, useClass: PrismaProductsRepository },
  ],
})
export class ProductsModule {}
