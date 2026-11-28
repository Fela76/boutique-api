import { Module } from '@nestjs/common';

/**
 * Unités de base — coquille, étape 2 (tâche C-01). Story PRD-01 ; RG-17.
 * 15 unités sont créées avec la boutique (`prisma/default-data.ts`) ;
 * l'admin en ajoute depuis le formulaire produit. `decimale` dit si
 * l'unité accepte 2,5 (kg, litre…).
 */
@Module({})
export class UnitsModule {}
