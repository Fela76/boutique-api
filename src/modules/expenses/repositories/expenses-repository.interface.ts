export const EXPENSES_REPOSITORY = Symbol('EXPENSES_REPOSITORY');

export interface ExpenseCategoryRow {
  id: string;
  nom: string;
  actif: boolean;
  depenses: number;
}

export interface ExpenseRow {
  id: string;
  categoryId: string;
  categorie: string;
  montant: bigint;
  moyen: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';
  /** AAAA-MM-JJ. */
  date: string;
  description: string | null;
  creePar: string;
  annulation: { le: Date; motif: string; par: string } | null;
  createdAt: Date;
}

export interface ExpenseFilters {
  from?: string;
  to?: string;
  categoryId?: string;
  statut?: 'ACTIVE' | 'ANNULEE';
  search?: string;
}

export interface NewExpense {
  id: string;
  categoryId: string;
  montant: bigint;
  moyen: ExpenseRow['moyen'];
  date: string;
  description: string | null;
  userId: string;
  deviceId: string | null;
  occurredAt: Date;
}

export type ExpenseChanges = Partial<
  Pick<NewExpense, 'categoryId' | 'montant' | 'moyen' | 'date' | 'description'>
>;

export interface ExpenseTotals {
  total: bigint;
  nombre: number;
  parCategorie: {
    categoryId: string;
    categorie: string;
    total: bigint;
    nombre: number;
  }[];
}

export type UpdateOutcome =
  | { kind: 'updated'; row: ExpenseRow }
  | { kind: 'notFound' }
  | { kind: 'cancelled' };

export type CancelExpenseOutcome =
  'cancelled' | 'notFound' | 'alreadyCancelled';

export interface IExpensesRepository {
  listCategories(boutiqueId: string): Promise<ExpenseCategoryRow[]>;
  createCategory(boutiqueId: string, nom: string): Promise<ExpenseCategoryRow>;
  updateCategory(
    id: string,
    boutiqueId: string,
    changes: { nom?: string; actif?: boolean },
  ): Promise<ExpenseCategoryRow | null>;

  /** La catégorie, si elle existe dans cette boutique. */
  findCategory(
    id: string,
    boutiqueId: string,
  ): Promise<{ id: string; actif: boolean } | null>;

  list(
    boutiqueId: string,
    filters: ExpenseFilters,
    page: { skip: number; take: number },
    sort: { by: 'date' | 'montant'; order: 'asc' | 'desc' },
  ): Promise<{ items: ExpenseRow[]; total: number }>;

  /** Totaux des dépenses actives qui correspondent aux filtres, par catégorie. */
  summary(boutiqueId: string, filters: ExpenseFilters): Promise<ExpenseTotals>;

  findById(id: string, boutiqueId: string): Promise<ExpenseRow | null>;

  /** Crée la dépense ; si l'identifiant existe déjà (rejeu hors ligne), renvoie l'existante. */
  create(boutiqueId: string, input: NewExpense): Promise<ExpenseRow>;

  update(
    id: string,
    boutiqueId: string,
    changes: ExpenseChanges,
  ): Promise<UpdateOutcome>;

  cancel(
    id: string,
    boutiqueId: string,
    input: { motif: string; userId: string; now: Date },
  ): Promise<CancelExpenseOutcome>;
}
