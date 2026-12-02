import { NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { ListMovementsQueryDto, ReverseMovementDto } from './dto/movement.dto';
import type {
  IMovementsRepository,
  MovementFilters,
  MovementRow,
  ReverseInput,
  ReverseOutcome,
} from './repositories/movements-repository.interface';
import { StockMovementsService } from './stock-movements.service';

const NOW = new Date('2026-12-01T10:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: 'd1',
  role: 'ADMIN',
} as unknown as AuthenticatedUser;

function row(partial: Partial<MovementRow> = {}): MovementRow {
  return {
    id: 'm1',
    type: 'SORTIE',
    quantite: -3,
    stockAvant: 10,
    stockApres: 7,
    coutUnitaire: 1800n,
    motif: 'PRODUIT_ENDOMMAGE',
    precision: null,
    refType: null,
    refId: null,
    annuleMouvementId: null,
    annuleParId: null,
    supplierId: null,
    occurredAt: NOW,
    product: {
      id: 'p1',
      nom: 'Savon',
      unit: { nom: 'pièce', decimale: false },
    },
    user: { id: 'u1', nom: 'Fodé' },
    device: { id: 'd1', nom: 'Caisse 1' },
    ...partial,
  };
}

class FakeRepository implements IMovementsRepository {
  lastFilters: MovementFilters | undefined;
  lastReverse:
    { boutiqueId: string; id: string; input: ReverseInput } | undefined;
  constructor(
    private readonly rows: MovementRow[] = [],
    private readonly outcome: ReverseOutcome = { kind: 'notFound' },
  ) {}

  list(_boutiqueId: string, filters: MovementFilters) {
    this.lastFilters = filters;
    return Promise.resolve({ items: this.rows, total: this.rows.length });
  }

  findById(id: string) {
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }

  reverse(boutiqueId: string, id: string, input: ReverseInput) {
    this.lastReverse = { boutiqueId, id, input };
    return Promise.resolve(this.outcome);
  }
}

const query = (partial: Partial<ListMovementsQueryDto> = {}) =>
  Object.assign(new ListMovementsQueryDto(), partial);
const reverseDto = (motif: string) =>
  Object.assign(new ReverseMovementDto(), { motif });

async function codeOf(promise: Promise<unknown>): Promise<unknown> {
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

describe('StockMovementsService.list', () => {
  it('présente le mouvement avec sa valeur, son produit, son auteur et son appareil', async () => {
    const page = await new StockMovementsService(
      new FakeRepository([row()]),
    ).list(admin, query());

    expect(page.items[0]).toMatchObject({
      id: 'm1',
      type: 'SORTIE',
      quantite: -3,
      stockAvant: 10,
      stockApres: 7,
      coutUnitaire: 1800,
      valeur: -5400,
      annulable: true,
      produit: { id: 'p1', nom: 'Savon', unite: 'pièce', decimale: false },
      utilisateur: { id: 'u1', nom: 'Fodé' },
      appareil: { id: 'd1', nom: 'Caisse 1' },
      occurredAt: '2026-12-01T10:00:00.000Z',
    });
    expect(page).toMatchObject({ total: 1, page: 1, limit: 20 });
  });

  it('un mouvement de vente, déjà annulé ou inverse n’est pas annulable', async () => {
    const page = await new StockMovementsService(
      new FakeRepository([
        row({ id: 'a', type: 'VENTE' }),
        row({ id: 'b', annuleParId: 'z' }),
        row({ id: 'c', type: 'ANNULATION_MOUVEMENT', annuleMouvementId: 'b' }),
        row({ id: 'd', type: 'INVENTAIRE' }),
        row({ id: 'e', type: 'RECEPTION', quantite: 24 }),
      ]),
    ).list(admin, query());

    expect(page.items.map((m) => m.annulable)).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('transmet les filtres, la période et la pagination', async () => {
    const repository = new FakeRepository();

    await new StockMovementsService(repository).list(
      admin,
      query({
        productId: 'p1',
        type: 'SORTIE',
        userId: 'u1',
        from: '2026-11-01T00:00:00Z',
        to: '2026-11-30T23:59:59Z',
        search: 'savon',
        page: 3,
        limit: 10,
        sortOrder: 'asc',
      }),
    );

    expect(repository.lastFilters).toEqual({
      productId: 'p1',
      type: 'SORTIE',
      userId: 'u1',
      from: new Date('2026-11-01T00:00:00Z'),
      to: new Date('2026-11-30T23:59:59Z'),
      search: 'savon',
      sortOrder: 'asc',
      skip: 20,
      take: 10,
    });
  });

  it('sans filtre : du plus récent au plus ancien', async () => {
    const repository = new FakeRepository();

    await new StockMovementsService(repository).list(admin, query());

    expect(repository.lastFilters).toEqual({
      sortOrder: 'desc',
      skip: 0,
      take: 20,
    });
  });
});

describe('StockMovementsService.get', () => {
  it('donne le mouvement', async () => {
    const found = await new StockMovementsService(
      new FakeRepository([row()]),
    ).get(admin, 'm1');

    expect(found.id).toBe('m1');
  });

  it('mouvement inconnu ou d’une autre boutique : introuvable', async () => {
    await expect(
      new StockMovementsService(new FakeRepository()).get(admin, 'zz'),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('StockMovementsService.reverse', () => {
  it('crée le mouvement inverse au nom de l’utilisateur, motif nettoyé', async () => {
    const inverse = row({
      id: 'm2',
      type: 'ANNULATION_MOUVEMENT',
      quantite: 3,
    });
    const repository = new FakeRepository([], {
      kind: 'reversed',
      movement: inverse,
    });

    const result = await new StockMovementsService(repository).reverse(
      admin,
      'm1',
      reverseDto('  Erreur de saisie  '),
      NOW,
    );

    expect(result).toMatchObject({ id: 'm2', quantite: 3, annulable: false });
    expect(repository.lastReverse).toEqual({
      boutiqueId: 'b1',
      id: 'm1',
      input: {
        userId: 'u1',
        deviceId: 'd1',
        motif: 'Erreur de saisie',
        now: NOW,
      },
    });
  });

  it('déjà annulé : MOVEMENT_ALREADY_REVERSED avec le mouvement d’annulation', async () => {
    const service = new StockMovementsService(
      new FakeRepository([], { kind: 'alreadyReversed', reversedById: 'm9' }),
    );

    expect(
      await codeOf(service.reverse(admin, 'm1', reverseDto('Erreur'))),
    ).toEqual({
      code: ErrorCode.MOVEMENT_ALREADY_REVERSED,
      status: 409,
      details: { reversedById: 'm9' },
    });
  });

  it('mouvement de vente : MOVEMENT_NOT_REVERSIBLE, on annule la vente', async () => {
    const service = new StockMovementsService(
      new FakeRepository([], { kind: 'notReversible', type: 'VENTE' }),
    );

    expect(
      await codeOf(service.reverse(admin, 'm1', reverseDto('Erreur'))),
    ).toMatchObject({
      code: ErrorCode.MOVEMENT_NOT_REVERSIBLE,
      status: 422,
    });
  });

  it('mouvement introuvable : 404', async () => {
    await expect(
      new StockMovementsService(new FakeRepository()).reverse(
        admin,
        'zz',
        reverseDto('Erreur'),
      ),
    ).rejects.toThrow(NotFoundException);
  });
});
