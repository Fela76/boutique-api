import { NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { CreateCorrectionDto, CreateExitDto } from './dto/operations.dto';
import type {
  IMovementsRepository,
  MovementRow,
} from './repositories/movements-repository.interface';
import type {
  CountInput,
  CountOutcome,
  ExitInput,
  IOperationsRepository,
  OperationProduct,
} from './repositories/operations-repository.interface';
import { StockOperationsService } from './stock-operations.service';

const NOW = new Date('2026-12-02T09:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: 'd1',
  role: 'ADMIN',
} as unknown as AuthenticatedUser;

const piece: OperationProduct = {
  id: 'p1',
  unit: { nom: 'pièce', decimale: false },
};
const kilo: OperationProduct = {
  id: 'p2',
  unit: { nom: 'kg', decimale: true },
};

class FakeOperations implements IOperationsRepository {
  exits: ExitInput[] = [];
  counts: CountInput[] = [];
  constructor(
    private readonly products: OperationProduct[] = [piece, kilo],
    private readonly suppliers: string[] = ['s1'],
    private readonly count: CountOutcome = {
      movementId: 'm1',
      stockAvant: 34,
      coutUnitaire: 1000n,
    },
  ) {}

  findProduct(_boutiqueId: string, productId: string) {
    return Promise.resolve(
      this.products.find((p) => p.id === productId) ?? null,
    );
  }

  supplierExists(_boutiqueId: string, supplierId: string) {
    return Promise.resolve(this.suppliers.includes(supplierId));
  }

  recordExit(_boutiqueId: string, input: ExitInput) {
    this.exits.push(input);
    return Promise.resolve({ movementId: 'm1' });
  }

  recordCount(_boutiqueId: string, input: CountInput) {
    this.counts.push(input);
    return Promise.resolve(this.count);
  }
}

function movement(partial: Partial<MovementRow> = {}): MovementRow {
  return {
    id: 'm1',
    type: 'SORTIE',
    quantite: -3,
    stockAvant: 34,
    stockApres: 31,
    coutUnitaire: 1000n,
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
    device: null,
    ...partial,
  };
}

const movements = (
  row: MovementRow | null = movement(),
): IMovementsRepository => ({
  list: () => Promise.resolve({ items: [], total: 0 }),
  findById: () => Promise.resolve(row),
  reverse: () => Promise.resolve({ kind: 'notFound' }),
});

const exitDto = (partial: Partial<CreateExitDto> = {}) =>
  Object.assign(new CreateExitDto(), {
    productId: 'p1',
    quantite: 3,
    motif: 'PRODUIT_ENDOMMAGE',
    ...partial,
  });
const countDto = (partial: Partial<CreateCorrectionDto> = {}) =>
  Object.assign(new CreateCorrectionDto(), {
    productId: 'p1',
    quantiteComptee: 30,
    motif: 'COMPTAGE',
    ...partial,
  });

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

describe('StockOperationsService.exit', () => {
  it('enregistre la sortie au nom de l’utilisateur et rend le mouvement', async () => {
    const operations = new FakeOperations();
    const service = new StockOperationsService(operations, movements());

    const result = await service.exit(admin, exitDto({ precision: '  ' }), NOW);

    expect(result).toMatchObject({
      id: 'm1',
      type: 'SORTIE',
      quantite: -3,
      valeur: -3000,
    });
    expect(operations.exits).toEqual([
      {
        productId: 'p1',
        quantite: 3,
        motif: 'PRODUIT_ENDOMMAGE',
        precision: null,
        supplierId: null,
        userId: 'u1',
        deviceId: 'd1',
        now: NOW,
      },
    ]);
  });

  it('« Autre » sans précision : REASON_INVALID, rien n’est écrit', async () => {
    const operations = new FakeOperations();
    const service = new StockOperationsService(operations, movements());

    expect(
      await failure(service.exit(admin, exitDto({ motif: 'AUTRE' }))),
    ).toMatchObject({
      code: ErrorCode.REASON_INVALID,
      status: 422,
    });
    expect(operations.exits).toEqual([]);
  });

  it('« Autre » avec précision : accepté, précision gardée sans espaces autour', async () => {
    const operations = new FakeOperations();

    await new StockOperationsService(operations, movements()).exit(
      admin,
      exitDto({ motif: 'AUTRE', precision: ' Cadeau au voisin ' }),
      NOW,
    );

    expect(operations.exits[0]?.precision).toBe('Cadeau au voisin');
  });

  it('un motif de correction ne convient pas à une sortie', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    expect(
      await failure(
        service.exit(admin, exitDto({ motif: 'COMPTAGE' as never })),
      ),
    ).toMatchObject({ code: ErrorCode.REASON_INVALID });
  });

  it('une unité qui ne se divise pas refuse 1,5 : DECIMAL_NOT_ALLOWED', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    expect(
      await failure(service.exit(admin, exitDto({ quantite: 1.5 }))),
    ).toEqual({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: 422,
      details: { unit: 'pièce' },
    });
  });

  it('une unité décimale accepte 1,5', async () => {
    const operations = new FakeOperations();

    await new StockOperationsService(operations, movements()).exit(
      admin,
      exitDto({ productId: 'p2', quantite: 1.5 }),
      NOW,
    );

    expect(operations.exits[0]?.quantite).toBe(1.5);
  });

  it('produit inconnu ou d’une autre boutique : introuvable', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    await expect(
      service.exit(admin, exitDto({ productId: 'zz' })),
    ).rejects.toThrow(NotFoundException);
  });

  it('retour au fournisseur : le fournisseur est facultatif, mais doit exister', async () => {
    const operations = new FakeOperations();
    const service = new StockOperationsService(operations, movements());

    await service.exit(admin, exitDto({ motif: 'RETOUR_FOURNISSEUR' }), NOW);
    await service.exit(
      admin,
      exitDto({ motif: 'RETOUR_FOURNISSEUR', supplierId: 's1' }),
      NOW,
    );

    expect(operations.exits.map((e) => e.supplierId)).toEqual([null, 's1']);
    await expect(
      service.exit(
        admin,
        exitDto({ motif: 'RETOUR_FOURNISSEUR', supplierId: 'zz' }),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('un fournisseur n’a pas de sens pour une autre sortie', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    expect(
      await failure(service.exit(admin, exitDto({ supplierId: 's1' }))),
    ).toMatchObject({ code: ErrorCode.REASON_INVALID });
  });
});

describe('StockOperationsService.correct', () => {
  it('donne l’écart et sa valeur au coût de revient, avec le mouvement créé', async () => {
    const operations = new FakeOperations();
    const service = new StockOperationsService(
      operations,
      movements(
        movement({ type: 'CORRECTION', quantite: -4, motif: 'COMPTAGE' }),
      ),
    );

    const result = await service.correct(
      admin,
      countDto({ quantiteComptee: 30 }),
      NOW,
    );

    expect(result).toMatchObject({
      ecart: -4,
      valeurEcart: -4000,
      mouvement: { id: 'm1', type: 'CORRECTION', quantite: -4 },
    });
    expect(operations.counts[0]).toMatchObject({
      productId: 'p1',
      quantiteComptee: 30,
      motif: 'COMPTAGE',
      userId: 'u1',
    });
  });

  it('un excédent compté donne un écart positif', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    const result = await service.correct(
      admin,
      countDto({ quantiteComptee: 40 }),
      NOW,
    );

    expect(result).toMatchObject({ ecart: 6, valeurEcart: 6000 });
  });

  it('comptage égal au stock : écart nul, aucun mouvement', async () => {
    const service = new StockOperationsService(
      new FakeOperations([piece], [], {
        movementId: null,
        stockAvant: 34,
        coutUnitaire: 1000n,
      }),
      movements(),
    );

    expect(
      await service.correct(admin, countDto({ quantiteComptee: 34 }), NOW),
    ).toEqual({
      ecart: 0,
      valeurEcart: 0,
      mouvement: null,
    });
  });

  it('compter zéro est permis (étagère vide)', async () => {
    const operations = new FakeOperations();

    await new StockOperationsService(operations, movements()).correct(
      admin,
      countDto({ quantiteComptee: 0 }),
      NOW,
    );

    expect(operations.counts[0]?.quantiteComptee).toBe(0);
  });

  it('« Autre » sans précision : REASON_INVALID ; un motif de sortie ne convient pas', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    expect(
      await failure(service.correct(admin, countDto({ motif: 'AUTRE' }))),
    ).toMatchObject({
      code: ErrorCode.REASON_INVALID,
    });
    expect(
      await failure(
        service.correct(
          admin,
          countDto({ motif: 'CONSOMMATION_BOUTIQUE' as never }),
        ),
      ),
    ).toMatchObject({ code: ErrorCode.REASON_INVALID });
  });

  it('quantité comptée décimale sur une unité entière : DECIMAL_NOT_ALLOWED', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    expect(
      await failure(service.correct(admin, countDto({ quantiteComptee: 2.5 }))),
    ).toMatchObject({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      details: { unit: 'pièce' },
    });
  });

  it('produit introuvable : 404', async () => {
    const service = new StockOperationsService(
      new FakeOperations(),
      movements(),
    );

    await expect(
      service.correct(admin, countDto({ productId: 'zz' })),
    ).rejects.toThrow(NotFoundException);
  });
});
