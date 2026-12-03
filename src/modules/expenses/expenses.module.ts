import { Module } from '@nestjs/common';
import {
  ExpenseCategoriesController,
  ExpensesController,
} from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { EXPENSES_REPOSITORY } from './repositories/expenses-repository.interface';
import { PrismaExpensesRepository } from './repositories/prisma-expenses.repository';

/**
 * Dépenses et catégories de dépenses (D-01). Story DEP-01.
 * Une dépense s'annule avec un motif, elle ne s'efface jamais. Hors ligne, `expense.create` part par
 * la synchronisation (identifiant créé sur l'appareil).
 */
@Module({
  controllers: [ExpenseCategoriesController, ExpensesController],
  exports: [ExpensesService],
  providers: [
    ExpensesService,
    { provide: EXPENSES_REPOSITORY, useClass: PrismaExpensesRepository },
  ],
})
export class ExpensesModule {}
