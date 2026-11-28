import { Module } from '@nestjs/common';

/**
 * Stock — coquille, étape 3 (tâches S-01 à S-05). Stories STK-01 à STK-09 ;
 * règles RG-02, RG-03, RG-24, RG-25.
 * Le stock est la somme des mouvements : chaque mouvement est créé par
 * `StockLedger` (à écrire en S-01), qui lit le stock avant, écrit
 * `stock_avant` / `stock_apres` et met à jour `product_stock` dans la même
 * transaction. Aucun autre module n'écrit dans `stock_movements`.
 * Déjà prêt et testé : `stock-rules.ts` (motifs, états, écarts, à commander).
 */
@Module({})
export class StockModule {}
