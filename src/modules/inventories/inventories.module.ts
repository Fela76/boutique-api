import { Module } from '@nestjs/common';

/**
 * Inventaires — coquille, étape 3 (tâche S-05). Story STK-06 ; RG-02, RG-03.
 * Une seule session EN_COURS à la fois. À la validation, dans une
 * transaction : figer `quantite_theorique`, calculer l'écart
 * (`stock/stock-rules.ts` → `inventoryGap`) et créer un mouvement
 * INVENTAIRE par écart non nul via le `StockLedger`.
 */
@Module({})
export class InventoriesModule {}
