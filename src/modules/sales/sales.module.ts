import { Module } from '@nestjs/common';

/**
 * Ventes — coquille, étape 4. Stories VTE-01 à VTE-11, HIS-01 à HIS-03 ; règles RG-04 à RG-12, RG-21.
 * Une ligne peut être vendue au conditionnement : `packaging.ts` convertit.
 * `sale-totals.ts` (total, monnaie, reste dû) est déjà prêt et testé.
 * Le service de vente sera appelé à la fois par `POST /sales` et par la
 * synchronisation : une seule implémentation.
 */
@Module({})
export class SalesModule {}
