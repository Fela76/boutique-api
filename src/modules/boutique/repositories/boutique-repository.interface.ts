import type { Boutique } from '@prisma/client';

export const BOUTIQUE_REPOSITORY = Symbol('BOUTIQUE_REPOSITORY');

export interface BoutiqueChanges {
  nom?: string;
  adresse?: string;
  telephone?: string;
  plafondRemisePct?: number;
}

export interface IBoutiqueRepository {
  findById(boutiqueId: string): Promise<Boutique | null>;
  update(boutiqueId: string, changes: BoutiqueChanges): Promise<Boutique>;
}
