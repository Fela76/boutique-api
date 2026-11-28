import { Module } from '@nestjs/common';

/**
 * Produits et conditionnements — coquille, étape 2 (tâches C-03 à C-06).
 * Stories PRD-01 à PRD-09 ; règles RG-15, RG-16, RG-17, RG-21.
 * Déjà prêts et testés : `ean13.ts` (codes internes), `packaging.ts`
 * (conversions carton ↔ unité de base, prix de gros).
 * Les coûts (prix d'achat, coût de revient) n'apparaissent dans la réponse
 * que pour `products.read-cost`.
 */
@Module({})
export class ProductsModule {}
