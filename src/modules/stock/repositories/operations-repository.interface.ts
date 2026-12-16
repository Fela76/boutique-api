import type { StockReason } from '@prisma/client';

export const OPERATIONS_REPOSITORY = Symbol('OPERATIONS_REPOSITORY');

export interface OperationProduct {
  id: string;
  unit: { nom: string; decimale: boolean };
}

interface OperationBase {
  productId: string;
  userId: string;
  deviceId: string | null;
  motif: StockReason;
  precision: string | null;
  now: Date;
}

export interface ExitInput extends OperationBase {
  /** Créé sur l'appareil ; absent : la base en crée un. */
  id?: string;
  /** Positive : le repository l'écrit en négatif. */
  quantite: number;
  supplierId: string | null;
}

export interface CountInput extends OperationBase {
  quantiteComptee: number;
}

export interface CountOutcome {
  /** Absent quand le comptage égale le stock. */
  movementId: string | null;
  stockAvant: number;
  coutUnitaire: bigint;
}

/** Écritures de stock saisies à la main : chacune est une transaction avec le grand livre. */
export interface IOperationsRepository {
  findProduct(
    boutiqueId: string,
    productId: string,
  ): Promise<OperationProduct | null>;

  supplierExists(boutiqueId: string, supplierId: string): Promise<boolean>;

  recordExit(
    boutiqueId: string,
    input: ExitInput,
  ): Promise<{ movementId: string }>;

  recordCount(boutiqueId: string, input: CountInput): Promise<CountOutcome>;
}
