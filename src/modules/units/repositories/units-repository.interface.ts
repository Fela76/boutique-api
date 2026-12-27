import type { Unit } from '@prisma/client';

export const UNITS_REPOSITORY = Symbol('UNITS_REPOSITORY');

export interface NewUnit {
  /** Donné par l'appareil ; sinon le dépôt en crée un. */
  id?: string;
  code: string;
  nom: string;
  decimale: boolean;
  /** Position d’affichage ; absent = 0 (tri par nom). */
  ordre?: number;
}

/** Le code et `decimale` ne changent jamais : les quantités en stock en dépendent. */
export interface UnitChanges {
  nom?: string;
  actif?: boolean;
}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface IUnitsRepository {
  /** Toutes les unités de la boutique, actives ou non, triées par `ordre` puis par nom. */
  list(boutiqueId: string): Promise<Unit[]>;
  create(boutiqueId: string, data: NewUnit): Promise<Unit>;
  update(
    id: string,
    boutiqueId: string,
    changes: UnitChanges,
  ): Promise<Unit | null>;
}
