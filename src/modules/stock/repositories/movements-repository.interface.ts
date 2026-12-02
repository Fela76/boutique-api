import type { StockMovementType, StockReason } from '@prisma/client';

export const MOVEMENTS_REPOSITORY = Symbol('MOVEMENTS_REPOSITORY');

/** Un mouvement de stock avec ce qu'il faut pour l'afficher. Montants en GNF (`bigint`). */
export interface MovementRow {
  id: string;
  type: StockMovementType;
  quantite: number;
  stockAvant: number;
  stockApres: number;
  coutUnitaire: bigint;
  motif: StockReason | null;
  precision: string | null;
  refType: string | null;
  refId: string | null;
  annuleMouvementId: string | null;
  /** Mouvement inverse qui annule celui-ci. */
  annuleParId: string | null;
  supplierId: string | null;
  occurredAt: Date;
  product: {
    id: string;
    nom: string;
    unit: { nom: string; decimale: boolean };
  };
  user: { id: string; nom: string };
  device: { id: string; nom: string } | null;
}

export interface MovementFilters {
  productId?: string;
  type?: StockMovementType;
  userId?: string;
  from?: Date;
  to?: Date;
  search?: string;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

export interface ReverseInput {
  userId: string;
  deviceId: string | null;
  motif: string;
  now: Date;
}

/** Résultat d'une annulation : le repository ne lève pas d'erreur HTTP, le service traduit. */
export type ReverseOutcome =
  | { kind: 'reversed'; movement: MovementRow }
  | { kind: 'notFound' }
  | { kind: 'notReversible'; type: StockMovementType }
  | { kind: 'alreadyReversed'; reversedById: string };

export interface IMovementsRepository {
  list(
    boutiqueId: string,
    filters: MovementFilters,
  ): Promise<{ items: MovementRow[]; total: number }>;

  findById(id: string, boutiqueId: string): Promise<MovementRow | null>;

  /**
   * Crée le mouvement inverse dans une transaction (RG-25) : jamais de
   * suppression, un mouvement ne s'annule qu'une fois.
   */
  reverse(
    boutiqueId: string,
    id: string,
    input: ReverseInput,
  ): Promise<ReverseOutcome>;
}
