import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { PrismaCategoriesRepository } from './repositories/prisma-categories.repository';
import { CATEGORIES_REPOSITORY } from './repositories/categories-repository.interface';

/**
 * Catégories de produits (CAT-01 à CAT-03) : une seule liste, sans
 * sous-catégories. Créer, renommer, désactiver ; jamais supprimer.
 */
@Module({
  controllers: [CategoriesController],
  exports: [CategoriesService],
  providers: [
    CategoriesService,
    { provide: CATEGORIES_REPOSITORY, useClass: PrismaCategoriesRepository },
  ],
})
export class CategoriesModule {}
