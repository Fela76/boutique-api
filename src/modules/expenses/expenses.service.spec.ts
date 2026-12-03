import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import {
  ExpenseCategoriesController,
  ExpensesController,
} from './expenses.controller';
import { ExpensesService } from './expenses.service';
import type {
  ExpenseCategoryRow,
  ExpenseChanges,
  ExpenseRow,
  IExpensesRepository,
  NewExpense,
  CancelExpenseOutcome,
  UpdateOutcome,
} from './repositories/expenses-repository.interface';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;

const row = (over: Partial<ExpenseRow> = {}): ExpenseRow => ({
  id: 'e1',
  categoryId: 'k1',
  categorie: 'Loyer',
  montant: 150_000n,
  moyen: 'ESPECES',
  date: '2026-12-02',
  description: null,
  creePar: 'Admin',
  annulation: null,
  createdAt: new Date('2026-12-02T09:00:00.000Z'),
  ...over,
});

const category = (
  over: Partial<ExpenseCategoryRow> = {},
): ExpenseCategoryRow => ({
  id: 'k1',
  nom: 'Loyer',
  actif: true,
  depenses: 0,
  ...over,
});

class FakeRepository implements IExpensesRepository {
  created: NewExpense | undefined;
  changes: ExpenseChanges | undefined;
  constructor(
    private readonly stored: ExpenseRow | null = null,
    private readonly categories: ExpenseCategoryRow[] = [category()],
    private readonly updateOutcome: UpdateOutcome = {
      kind: 'updated',
      row: row(),
    },
    private readonly cancelOutcome: CancelExpenseOutcome = 'cancelled',
  ) {}
  listCategories() {
    return Promise.resolve(this.categories);
  }
  createCategory(_b: string, nom: string) {
    return Promise.resolve(category({ id: 'new', nom }));
  }
  updateCategory(id: string) {
    return Promise.resolve(this.categories.find((c) => c.id === id) ?? null);
  }
  findCategory(id: string) {
    const found = this.categories.find((c) => c.id === id);
    return Promise.resolve(
      found === undefined ? null : { id: found.id, actif: found.actif },
    );
  }
  list() {
    return Promise.resolve({
      items: this.stored === null ? [] : [this.stored],
      total: 1,
    });
  }
  summary() {
    return Promise.resolve({
      total: 200_000n,
      nombre: 2,
      parCategorie: [
        { categoryId: 'k1', categorie: 'Loyer', total: 200_000n, nombre: 2 },
      ],
    });
  }
  findById() {
    return Promise.resolve(this.stored);
  }
  create(_b: string, input: NewExpense) {
    this.created = input;
    return Promise.resolve(row({ id: input.id }));
  }
  update(_id: string, _b: string, changes: ExpenseChanges) {
    this.changes = changes;
    return Promise.resolve(this.updateOutcome);
  }
  cancel() {
    return Promise.resolve(this.cancelOutcome);
  }
}

const dto = {
  categoryId: 'k1',
  montant: 150_000,
  moyen: 'ESPECES' as const,
  date: '2026-12-02',
};

describe('ExpensesService — dépenses', () => {
  it('crée une dépense avec la description nettoyée et l’heure de la saisie', async () => {
    const repository = new FakeRepository();

    const result = await new ExpensesService(repository).create(
      admin,
      { ...dto, description: '  Loyer de décembre ' },
      new Date('2026-12-02T09:00:00.000Z'),
    );

    expect(repository.created).toMatchObject({
      categoryId: 'k1',
      montant: 150_000n,
      description: 'Loyer de décembre',
      userId: 'u1',
      occurredAt: new Date('2026-12-02T09:00:00.000Z'),
    });
    expect(result).toMatchObject({ montant: 150_000, date: '2026-12-02' });
  });

  it('une description vide devient « pas de description »', async () => {
    const repository = new FakeRepository();

    await new ExpensesService(repository).create(admin, {
      ...dto,
      description: '   ',
    });

    expect(repository.created?.description).toBeNull();
  });

  it('rejouer la création (même id) renvoie la dépense sans rien écrire', async () => {
    const repository = new FakeRepository(row());

    await new ExpensesService(repository).create(admin, { ...dto, id: 'e1' });

    expect(repository.created).toBeUndefined();
  });

  it('une catégorie inconnue ou désactivée est refusée (400)', async () => {
    await expect(
      new ExpensesService(new FakeRepository(null, [])).create(admin, dto),
    ).rejects.toThrow(BadRequestException);
    await expect(
      new ExpensesService(
        new FakeRepository(null, [category({ actif: false })]),
      ).create(admin, dto),
    ).rejects.toThrow(BadRequestException);
  });

  it('modifier : seuls les champs donnés changent', async () => {
    const repository = new FakeRepository();

    await new ExpensesService(repository).update(admin, 'e1', {
      montant: 175_000,
      description: '',
    });

    expect(repository.changes).toEqual({
      montant: 175_000n,
      description: null,
    });
  });

  it('modifier une dépense annulée : EXPENSE_CANCELLED (409) ; inconnue : 404', async () => {
    await expect(
      new ExpensesService(
        new FakeRepository(null, undefined, { kind: 'cancelled' }),
      ).update(admin, 'e1', {}),
    ).rejects.toMatchObject({ code: ErrorCode.EXPENSE_CANCELLED, status: 409 });
    await expect(
      new ExpensesService(
        new FakeRepository(null, undefined, { kind: 'notFound' }),
      ).update(admin, 'zz', {}),
    ).rejects.toThrow(NotFoundException);
  });

  it('annuler : le motif est nettoyé ; déjà annulée : EXPENSE_CANCELLED ; inconnue : 404', async () => {
    const ok = new FakeRepository(row());
    await expect(
      new ExpensesService(ok).cancel(admin, 'e1', { motif: ' Doublon ' }),
    ).resolves.toMatchObject({
      id: 'e1',
    });
    await expect(
      new ExpensesService(
        new FakeRepository(row(), undefined, undefined, 'alreadyCancelled'),
      ).cancel(admin, 'e1', {
        motif: 'Doublon',
      }),
    ).rejects.toMatchObject({ code: ErrorCode.EXPENSE_CANCELLED });
    await expect(
      new ExpensesService(
        new FakeRepository(null, undefined, undefined, 'notFound'),
      ).cancel(admin, 'zz', {
        motif: 'Doublon',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('une dépense annulée est rendue avec son motif', async () => {
    const result = await new ExpensesService(
      new FakeRepository(
        row({
          annulation: {
            le: new Date('2026-12-03T08:00:00.000Z'),
            motif: 'Doublon',
            par: 'Admin',
          },
        }),
      ),
    ).get(admin, 'e1');

    expect(result.annulation).toEqual({
      le: '2026-12-03T08:00:00.000Z',
      motif: 'Doublon',
      par: 'Admin',
    });
  });

  it('le résumé donne le total et les totaux par catégorie', async () => {
    const result = await new ExpensesService(new FakeRepository()).summary(
      admin,
      {
        page: 1,
        limit: 20,
        skip: 0,
        sortBy: 'date',
        sortOrder: 'desc',
      } as never,
    );

    expect(result).toEqual({
      total: 200_000,
      nombre: 2,
      parCategorie: [
        { categoryId: 'k1', categorie: 'Loyer', total: 200_000, nombre: 2 },
      ],
    });
  });
});

describe('ExpensesService — catégories', () => {
  it('refuse un nom déjà pris, sans tenir compte de la casse ni des accents (NAME_ALREADY_USED)', async () => {
    await expect(
      new ExpensesService(
        new FakeRepository(null, [category({ nom: 'Électricité' })]),
      ).createCategory(admin, {
        nom: ' electricite ',
      }),
    ).rejects.toMatchObject({ code: ErrorCode.NAME_ALREADY_USED });
  });

  it('crée une catégorie au nom nettoyé ; renommer vers son propre nom est permis', async () => {
    const service = new ExpensesService(new FakeRepository());

    await expect(
      service.createCategory(admin, { nom: ' Eau ' }),
    ).resolves.toMatchObject({ nom: 'Eau' });
    await expect(
      service.updateCategory(admin, 'k1', { nom: 'loyer' }),
    ).resolves.toMatchObject({ id: 'k1' });
  });

  it('une catégorie inconnue : 404', async () => {
    await expect(
      new ExpensesService(new FakeRepository(null, [])).updateCategory(
        admin,
        'zz',
        { actif: false },
      ),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('permissions des dépenses', () => {
  it('tout exige expenses.manage', () => {
    const reflector = new Reflector();
    for (const name of [
      'list',
      'summary',
      'get',
      'create',
      'update',
      'cancel',
    ] as const) {
      expect(
        reflector.get<string | undefined>(
          PERMISSION_KEY,
          ExpensesController.prototype[name],
        ),
      ).toBe('expenses.manage');
    }
    for (const name of ['list', 'create', 'update'] as const) {
      expect(
        reflector.get<string | undefined>(
          PERMISSION_KEY,
          ExpenseCategoriesController.prototype[name],
        ),
      ).toBe('expenses.manage');
    }
  });
});
