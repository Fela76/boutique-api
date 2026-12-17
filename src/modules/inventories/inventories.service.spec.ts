import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import {
  CreateInventoryDto,
  ListInventoriesQueryDto,
  SetCountDto,
} from './dto/inventory.dto';
import { InventoriesService, toLine } from './inventories.service';
import type {
  CreateOutcome,
  EditOutcome,
  IInventoriesRepository,
  InventoryDetailRow,
  InventoryFilters,
  InventoryLineRow,
  InventoryRow,
  OperationProduct,
  ValidateInput,
  ValidateOutcome,
} from './repositories/inventories-repository.interface';

const NOW = new Date('2026-12-02T10:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: 'd1',
} as unknown as AuthenticatedUser;

function inventory(partial: Partial<InventoryRow> = {}): InventoryRow {
  return {
    id: 'i1',
    numero: 'INV-001',
    statut: 'EN_COURS',
    note: null,
    creePar: 'Fodé',
    validePar: null,
    produits: 2,
    ecarts: null,
    valeurEcart: null,
    createdAt: NOW,
    valideLe: null,
    ...partial,
  };
}

function line(partial: Partial<InventoryLineRow> = {}): InventoryLineRow {
  return {
    productId: 'p1',
    nom: 'Savon Lux',
    imageUrl: null,
    category: null,
    unit: { nom: 'pièce', decimale: false },
    quantiteComptee: 30,
    theoriqueFige: null,
    ecartFige: null,
    valeurEcartFige: null,
    stockActuel: 34,
    bougeDepuis: 0,
    coutRevient: 1000n,
    ...partial,
  };
}

class FakeRepository implements IInventoriesRepository {
  record = () => Promise.resolve();
  filters: InventoryFilters | undefined;
  created: { userId: string; note: string | null } | undefined;
  set: { productId: string; quantity: number } | undefined;
  validated: ValidateInput | undefined;
  constructor(
    public detail: InventoryDetailRow | null = {
      inventory: inventory(),
      lines: [line()],
    },
    private readonly outcomes: {
      create?: CreateOutcome;
      edit?: EditOutcome;
      validate?: ValidateOutcome;
    } = {},
    private readonly products: OperationProduct[] = [
      { id: 'p1', unit: { nom: 'pièce', decimale: false } },
      { id: 'p2', unit: { nom: 'kg', decimale: true } },
    ],
  ) {}

  list(_boutiqueId: string, filters: InventoryFilters) {
    this.filters = filters;
    return Promise.resolve({ items: [inventory()], total: 1 });
  }

  findById() {
    return Promise.resolve(this.detail);
  }

  findProduct(_boutiqueId: string, productId: string) {
    return Promise.resolve(
      this.products.find((p) => p.id === productId) ?? null,
    );
  }

  create(_boutiqueId: string, input: { userId: string; note: string | null }) {
    this.created = input;
    return Promise.resolve(
      this.outcomes.create ?? { kind: 'created' as const, id: 'i1' },
    );
  }

  setCount(_b: string, _id: string, productId: string, quantity: number) {
    this.set = { productId, quantity };
    return Promise.resolve(this.outcomes.edit ?? { kind: 'ok' as const });
  }

  removeCount() {
    return Promise.resolve(this.outcomes.edit ?? { kind: 'ok' as const });
  }

  validate(_b: string, _id: string, input: ValidateInput) {
    this.validated = input;
    return Promise.resolve(
      this.outcomes.validate ?? { kind: 'validated' as const },
    );
  }

  abandon() {
    return Promise.resolve(this.outcomes.edit ?? { kind: 'ok' as const });
  }
}

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppException) {
      return {
        code: error.code,
        status: error.getStatus(),
        details: error.details,
      };
    }
    throw error;
  }
  return null;
}

describe('toLine — l’écart d’une ligne', () => {
  it('en cours : compté − stock du moment, valorisé au coût de revient d’aujourd’hui', () => {
    expect(toLine(line(), false)).toMatchObject({
      quantiteTheorique: 34,
      quantiteComptee: 30,
      ecart: -4,
      valeurEcart: -4000,
    });
  });

  it('validée : les chiffres figés, même si le stock a bougé depuis', () => {
    const frozen = line({
      theoriqueFige: 40,
      ecartFige: -10,
      valeurEcartFige: -9000n,
      stockActuel: 12,
      bougeDepuis: 0,
      coutRevient: 5000n,
    });

    expect(toLine(frozen, true)).toMatchObject({
      quantiteTheorique: 40,
      ecart: -10,
      valeurEcart: -9000,
    });
  });

  it('une ligne jamais figée est recalculée, même dans une session validée', () => {
    expect(toLine(line(), true).ecart).toBe(-4);
  });

  it('compté égal au stock : écart nul', () => {
    expect(toLine(line({ quantiteComptee: 34 }), false)).toMatchObject({
      ecart: 0,
      valeurEcart: 0,
    });
  });

  it('compter zéro un stock négatif donne un écart positif', () => {
    expect(
      toLine(line({ quantiteComptee: 0, stockActuel: -2 }), false).ecart,
    ).toBe(2);
  });
});

describe('InventoriesService', () => {
  it('liste avec filtres et pagination', async () => {
    const repository = new FakeRepository();
    const query = Object.assign(new ListInventoriesQueryDto(), {
      search: 'inv',
      statut: 'VALIDE' as const,
      page: 2,
      limit: 10,
    });

    const page = await new InventoriesService(repository).list(admin, query);

    expect(repository.filters).toEqual({
      search: 'inv',
      statut: 'VALIDE',
      sortOrder: 'desc',
      skip: 10,
      take: 10,
    });
    expect(page.items[0]).toMatchObject({ numero: 'INV-001', produits: 2 });
  });

  it('le détail donne les lignes, le nombre d’écarts et leur valeur totale', async () => {
    const repository = new FakeRepository({
      inventory: inventory(),
      lines: [
        line(),
        line({ productId: 'p2', quantiteComptee: 34 }),
        line({ productId: 'p3', quantiteComptee: 40, coutRevient: 500n }),
      ],
    });

    const detail = await new InventoriesService(repository).get(admin, 'i1');

    expect(detail.lignes).toHaveLength(3);
    expect(detail.nbEcarts).toBe(2);
    expect(detail.totalEcart).toBe(-4000 + 3000);
  });

  it('inventaire inconnu ou d’une autre boutique : 404', async () => {
    const service = new InventoriesService(new FakeRepository(null));

    await expect(service.get(admin, 'zz')).rejects.toThrow(NotFoundException);
  });

  it('crée une session au nom de l’utilisateur, note nettoyée', async () => {
    const repository = new FakeRepository();

    await new InventoriesService(repository).create(
      admin,
      Object.assign(new CreateInventoryDto(), { note: '  Fin d’année ' }),
    );

    expect(repository.created).toEqual({ userId: 'u1', note: 'Fin d’année' });
  });

  it('une session est déjà en cours : INVENTORY_ALREADY_OPEN avec son identifiant', async () => {
    const service = new InventoriesService(
      new FakeRepository(undefined, {
        create: { kind: 'alreadyOpen', inventoryId: 'i0' },
      }),
    );

    expect(
      await failure(service.create(admin, new CreateInventoryDto())),
    ).toEqual({
      code: ErrorCode.INVENTORY_ALREADY_OPEN,
      status: 409,
      details: { inventoryId: 'i0' },
    });
  });

  it('enregistre un comptage et rend la ligne', async () => {
    const repository = new FakeRepository();

    const result = await new InventoriesService(repository).setCount(
      admin,
      'i1',
      'p1',
      Object.assign(new SetCountDto(), { quantiteComptee: 30 }),
    );

    expect(repository.set).toEqual({ productId: 'p1', quantity: 30 });
    expect(result).toMatchObject({ productId: 'p1', ecart: -4 });
  });

  it('une unité entière refuse une quantité décimale, une unité décimale l’accepte', async () => {
    const repository = new FakeRepository({
      inventory: inventory(),
      lines: [line({ productId: 'p2', unit: { nom: 'kg', decimale: true } })],
    });
    const service = new InventoriesService(repository);
    const dto = Object.assign(new SetCountDto(), { quantiteComptee: 2.5 });

    expect(await failure(service.setCount(admin, 'i1', 'p1', dto))).toEqual({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: 422,
      details: { unit: 'pièce' },
    });
    await expect(
      service.setCount(admin, 'i1', 'p2', dto),
    ).resolves.toBeDefined();
  });

  it('produit inconnu : 404, rien n’est écrit', async () => {
    const repository = new FakeRepository();

    await expect(
      new InventoriesService(repository).setCount(
        admin,
        'i1',
        'zz',
        Object.assign(new SetCountDto(), { quantiteComptee: 1 }),
      ),
    ).rejects.toThrow(NotFoundException);
    expect(repository.set).toBeUndefined();
  });

  it('session terminée : INVENTORY_CLOSED pour un comptage, une suppression, un abandon', async () => {
    const service = new InventoriesService(
      new FakeRepository(undefined, { edit: { kind: 'closed' } }),
    );
    const dto = Object.assign(new SetCountDto(), { quantiteComptee: 1 });

    for (const attempt of [
      service.setCount(admin, 'i1', 'p1', dto),
      service.removeCount(admin, 'i1', 'p1'),
      service.abandon(admin, 'i1'),
    ]) {
      expect(await failure(attempt)).toMatchObject({
        code: ErrorCode.INVENTORY_CLOSED,
        status: 409,
      });
    }
  });

  it('valide au nom de l’utilisateur et rend la session', async () => {
    const repository = new FakeRepository();

    const result = await new InventoriesService(repository).validate(
      admin,
      'i1',
      NOW,
    );

    expect(repository.validated).toEqual({
      userId: 'u1',
      deviceId: 'd1',
      now: NOW,
    });
    expect(result.id).toBe('i1');
  });

  it('valider une session vide : refusé, avec un message clair', async () => {
    const service = new InventoriesService(
      new FakeRepository(undefined, { validate: { kind: 'empty' } }),
    );

    await expect(service.validate(admin, 'i1')).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('valider une session déjà validée : INVENTORY_CLOSED', async () => {
    const service = new InventoriesService(
      new FakeRepository(undefined, { validate: { kind: 'closed' } }),
    );

    expect(await failure(service.validate(admin, 'i1'))).toMatchObject({
      code: ErrorCode.INVENTORY_CLOSED,
    });
  });

  it('valider une session inconnue : 404', async () => {
    const service = new InventoriesService(
      new FakeRepository(undefined, { validate: { kind: 'notFound' } }),
    );

    await expect(service.validate(admin, 'zz')).rejects.toThrow(
      NotFoundException,
    );
  });
});
