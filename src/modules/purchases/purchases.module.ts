import { Module } from '@nestjs/common';

/**
 * Achats et réceptions — coquille, étape 3 (tâches S-07 à S-09).
 * Stories ACH-01 à ACH-08 ; règles RG-06, RG-13, RG-14, RG-22, RG-23.
 * Déjà prêts et testés : `cost-allocation.ts` (frais répartis, coût de
 * revient), `reception-status.ts` (reçu, partiel, en attente).
 * Une réception crée ses mouvements RECEPTION par le `StockLedger`.
 */
@Module({})
export class PurchasesModule {}
