import type { CategoryRef, UnitRef } from '../import/import-rows';
import type { NewProduct } from './products-repository.interface';

export const IMPORT_REPOSITORY = Symbol('IMPORT_REPOSITORY');

/** Un code-barres a été pris par un autre produit pendant l'import (deux imports en même temps). */
export class ImportConflictError extends Error {}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface IImportRepository {
  listUnits(boutiqueId: string): Promise<UnitRef[]>;
  listCategories(boutiqueId: string): Promise<CategoryRef[]>;
  /**
   * Parmi `codes`, ceux que portent déjà un produit actif ou un conditionnement
   * actif, avec le nom du produit (RG-15).
   */
  findUsedBarcodes(
    boutiqueId: string,
    codes: readonly string[],
  ): Promise<Map<string, string>>;
  /**
   * Crée tous les produits et leur première ligne d'historique des prix, en une
   * seule transaction : tout est enregistré, ou rien. Renvoie le nombre créé.
   */
  createMany(
    boutiqueId: string,
    userId: string,
    products: readonly NewProduct[],
  ): Promise<number>;
}
