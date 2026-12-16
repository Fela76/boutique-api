import { Module } from '@nestjs/common';
import { PrismaUnitsRepository } from './repositories/prisma-units.repository';
import { UNITS_REPOSITORY } from './repositories/units-repository.interface';
import { UnitsController } from './units.controller';
import { UnitsService } from './units.service';

/**
 * Unités de base (PRD-01, RG-17). 15 unités sont créées avec la boutique
 * (`prisma/default-data.ts`) ; l'admin en ajoute, les renomme ou les désactive.
 * `decimale` dit si l'unité accepte 2,5 (kg, litre…).
 */
@Module({
  controllers: [UnitsController],
  exports: [UnitsService],
  providers: [
    UnitsService,
    { provide: UNITS_REPOSITORY, useClass: PrismaUnitsRepository },
  ],
})
export class UnitsModule {}
