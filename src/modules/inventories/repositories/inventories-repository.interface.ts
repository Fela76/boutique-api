import type { InventoryStatusValue } from '../dto/inventory.dto';

export const INVENTORIES_REPOSITORY = Symbol('INVENTORIES_REPOSITORY');

/** Une session d'inventaire, sans ses lignes. */
export interface InventoryRow {
  id: string;
  numero: string;
  statut: InventoryStatusValue;
  note: string | null;
  creePar: string;
  validePar: string | null;
  /** Produits comptés. */
  produits: number;
  /** Produits dont l'écart n'est pas nul (session validée seulement). */
  ecarts: number | null;
  /** Somme des écarts, GNF (session validée seulement). */
  valeurEcart: bigint | null;
  createdAt: Date;
  valideLe: Date | null;
}

/** Une ligne : ce que la base garde, et de quoi calculer l'écart du moment tant que la session est ouverte. */
export interface InventoryLineRow {
  productId: string;
  nom: string;
  imageUrl: string | null;
  category: { id: string; nom: string } | null;
  unit: { nom: string; decimale: boolean };
  quantiteComptee: number;
  /** Figés à la validation ; absents avant. */
  theoriqueFige: number | null;
  ecartFige: number | null;
  valeurEcartFige: bigint | null;
  /** Le stock et le coût d'aujourd'hui, pour l'écart d'une session en cours. */
  stockActuel: number;
  coutRevient: bigint;
}

export interface InventoryDetailRow {
  inventory: InventoryRow;
  lines: InventoryLineRow[];
}

export interface InventoryFilters {
  search?: string;
  statut?: InventoryStatusValue;
  sortOrder: 'asc' | 'desc';
  skip: number;
  take: number;
}

export interface OperationProduct {
  id: string;
  unit: { nom: string; decimale: boolean };
}

/** Les écritures ne lèvent pas d'erreur HTTP : le repository dit ce qui s'est passé, le service traduit. */
export type CreateOutcome =
  | { kind: 'created'; id: string }
  | { kind: 'alreadyOpen'; inventoryId: string };

export type EditOutcome =
  { kind: 'ok' } | { kind: 'notFound' } | { kind: 'closed' };

export type ValidateOutcome =
  | { kind: 'validated' }
  | { kind: 'notFound' }
  | { kind: 'closed' }
  | { kind: 'empty' };

export interface ValidateInput {
  userId: string;
  deviceId: string | null;
  now: Date;
  /** Comptages faits sans Internet : ce qui a bougé depuis chaque comptage est gardé. */
  depuisComptage?: boolean;
}

export interface RecordInput extends ValidateInput {
  note: string | null;
  lines: { productId: string; quantiteComptee: number; compteLe: Date }[];
}

export interface IInventoriesRepository {
  /** Crée un inventaire déjà validé ; rejoué avec le même identifiant, ne fait rien. */
  record(boutiqueId: string, id: string, input: RecordInput): Promise<void>;

  list(
    boutiqueId: string,
    filters: InventoryFilters,
  ): Promise<{ items: InventoryRow[]; total: number }>;

  findById(boutiqueId: string, id: string): Promise<InventoryDetailRow | null>;

  findProduct(
    boutiqueId: string,
    productId: string,
  ): Promise<OperationProduct | null>;

  /** Une seule session en cours par boutique : sinon `alreadyOpen`. */
  create(
    boutiqueId: string,
    input: { userId: string; note: string | null },
  ): Promise<CreateOutcome>;

  /** Ajoute ou remplace le comptage d'un produit, dans une session en cours. */
  setCount(
    boutiqueId: string,
    id: string,
    productId: string,
    quantity: number,
    now: Date,
  ): Promise<EditOutcome>;

  removeCount(
    boutiqueId: string,
    id: string,
    productId: string,
  ): Promise<EditOutcome>;

  /**
   * Fige le stock théorique de chaque ligne et crée un mouvement INVENTAIRE par
   * écart non nul, dans une seule transaction (RG-02).
   */
  validate(
    boutiqueId: string,
    id: string,
    input: ValidateInput,
  ): Promise<ValidateOutcome>;

  abandon(boutiqueId: string, id: string): Promise<EditOutcome>;
}
