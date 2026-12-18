import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import {
  CreatePurchaseDto,
  ListPurchasesQueryDto,
  PurchaseLineInputDto,
  UpdatePurchaseDto,
} from './dto/purchase.dto';
import { PurchasesService } from './purchases.service';
import type {
  IPurchasesRepository,
  NewPurchase,
  PurchasableProduct,
  PurchaseDetailRow,
  PurchaseFilters,
  PurchaseReplacement,
} from './repositories/purchases-repository.interface';

const NOW = new Date('2026-12-02T10:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: 'd1',
} as unknown as AuthenticatedUser;

const savon: PurchasableProduct = {
  id: 'p1',
  actif: true,
  unit: { nom: 'pièce', decimale: false },
  packagings: [
    { id: 'k1', nom: 'Carton', quantiteBase: 24, actif: true },
    { id: 'k0', nom: 'Ancien pack', quantiteBase: 6, actif: false },
  ],
};
const riz: PurchasableProduct = {
  id: 'p2',
  actif: true,
  unit: { nom: 'kg', decimale: true },
  packagings: [],
};
const ancien: PurchasableProduct = { ...savon, id: 'p3', actif: false };

function detail(partial: Partial<PurchaseDetailRow> = {}): PurchaseDetailRow {
  return {
    id: 'a1',
    numero: 'ACH-0001',
    date: '2026-12-02',
    supplier: null,
    fournisseurLibre: null,
    totalMarchandise: 2_520_000n,
    paye: 0n,
    statutReception: 'EN_ATTENTE',
    produits: 1,
    createdAt: NOW,
    notes: null,
    creePar: 'Fodé',
    lignes: [],
    paiements: [],
    receptions: [],
    ...partial,
  };
}

class FakeRepository implements IPurchasesRepository {
  filters: PurchaseFilters | undefined;
  created: NewPurchase | undefined;
  replaced: PurchaseReplacement | undefined;
  constructor(
    private readonly stored: PurchaseDetailRow | null = detail(),
    private readonly supplier: { id: string; actif: boolean } | null = {
      id: 's1',
      actif: true,
    },
  ) {}

  list(_b: string, filters: PurchaseFilters) {
    this.filters = filters;
    return Promise.resolve({ items: [detail({ paye: 500_000n })], total: 1 });
  }

  findById() {
    return Promise.resolve(this.stored);
  }

  findSupplier() {
    return Promise.resolve(this.supplier);
  }

  findProducts(_b: string, ids: string[]) {
    return Promise.resolve(
      [savon, riz, ancien].filter((p) => ids.includes(p.id)),
    );
  }

  replace(_b: string, _id: string, input: PurchaseReplacement) {
    this.replaced = input;
    return Promise.resolve();
  }

  create(_b: string, input: NewPurchase) {
    this.created = input;
    return Promise.resolve({ id: 'a1' });
  }
}

const line = (partial: Partial<PurchaseLineInputDto> = {}) =>
  Object.assign(new PurchaseLineInputDto(), {
    productId: 'p1',
    packagingId: 'k1',
    nbConditionnements: 10,
    coutConditionnement: 252_000,
    ...partial,
  });
const dto = (partial: Partial<CreatePurchaseDto> = {}) =>
  Object.assign(new CreatePurchaseDto(), { lignes: [line()], ...partial });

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

describe('PurchasesService.create', () => {
  it('crée un achat : lignes en conditionnements, total, utilisateur, date du jour', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).create(admin, dto(), NOW);

    expect(repository.created).toMatchObject({
      date: '2026-12-02',
      supplierId: null,
      fournisseurLibre: null,
      totalMarchandise: 2_520_000n,
      paiement: null,
      userId: 'u1',
      deviceId: 'd1',
    });
    expect(repository.created?.lignes).toEqual([
      {
        productId: 'p1',
        packagingId: 'k1',
        nbConditionnements: 10,
        quantiteBaseParCond: 24,
        quantite: 240,
        coutTotal: 2_520_000n,
        coutUnitaire: 10_500n,
        datePeremption: null,
      },
    ]);
  });

  it('additionne plusieurs lignes, dont une à l’unité de base décimale', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).create(
      admin,
      dto({
        lignes: [
          line(),
          line({
            productId: 'p2',
            packagingId: null,
            nbConditionnements: 42.5,
            coutConditionnement: 7_600,
          }),
        ],
      }),
      NOW,
    );

    expect(repository.created?.totalMarchandise).toBe(2_520_000n + 323_000n);
    expect(repository.created?.lignes[1]).toMatchObject({
      packagingId: null,
      quantiteBaseParCond: 1,
      quantite: 42.5,
    });
  });

  it('garde la date donnée, un nom libre (sans fiche) et les notes nettoyées', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).create(
      admin,
      dto({
        date: '2026-11-30',
        fournisseurLibre: ' Marché de Madina ',
        notes: '  urgent ',
      }),
      NOW,
    );

    expect(repository.created).toMatchObject({
      date: '2026-11-30',
      fournisseurLibre: 'Marché de Madina',
      notes: 'urgent',
    });
  });

  it('une fiche fournisseur prime sur le nom libre', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).create(
      admin,
      dto({ supplierId: 's1', fournisseurLibre: 'Autre nom' }),
      NOW,
    );

    expect(repository.created).toMatchObject({
      supplierId: 's1',
      fournisseurLibre: null,
    });
  });

  it('fournisseur inconnu ou désactivé : refusé', async () => {
    await expect(
      new PurchasesService(new FakeRepository(detail(), null)).create(
        admin,
        dto({ supplierId: 's9' }),
        NOW,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      new PurchasesService(
        new FakeRepository(detail(), { id: 's1', actif: false }),
      ).create(admin, dto({ supplierId: 's1' }), NOW),
    ).rejects.toThrow(BadRequestException);
  });

  it('produit inconnu, désactivé ou conditionnement inactif ou étranger : refusé, rien n’est écrit', async () => {
    const repository = new FakeRepository();
    const service = new PurchasesService(repository);

    for (const bad of [
      line({ productId: 'inconnu' }),
      line({ productId: 'p3' }),
      line({ packagingId: 'k0' }),
      line({ packagingId: 'k-autre' }),
      line({ productId: 'p2', packagingId: 'k1' }),
    ]) {
      await expect(
        service.create(admin, dto({ lignes: [bad] }), NOW),
      ).rejects.toThrow(BadRequestException);
    }
    expect(repository.created).toBeUndefined();
  });

  it('un conditionnement se compte en entiers ; l’unité de base, selon l’unité', async () => {
    const service = new PurchasesService(new FakeRepository());

    expect(
      await failure(
        service.create(
          admin,
          dto({ lignes: [line({ nbConditionnements: 2.5 })] }),
          NOW,
        ),
      ),
    ).toMatchObject({ code: ErrorCode.DECIMAL_NOT_ALLOWED, status: 422 });
    expect(
      await failure(
        service.create(
          admin,
          dto({
            lignes: [line({ packagingId: null, nbConditionnements: 1.5 })],
          }),
          NOW,
        ),
      ),
    ).toEqual({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: 422,
      details: { unit: 'pièce' },
    });
  });

  it('enregistre le paiement initial, au plus le total', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).create(
      admin,
      dto({ paiement: { montant: 500_000, moyen: 'ORANGE_MONEY' } }),
      NOW,
    );

    expect(repository.created?.paiement).toEqual({
      montant: 500_000n,
      moyen: 'ORANGE_MONEY',
    });
  });

  it('un paiement égal au total est permis, un paiement plus grand est refusé avec le total', async () => {
    const service = new PurchasesService(new FakeRepository());

    await expect(
      service.create(
        admin,
        dto({ paiement: { montant: 2_520_000, moyen: 'ESPECES' } }),
        NOW,
      ),
    ).resolves.toBeDefined();
    expect(
      await failure(
        service.create(
          admin,
          dto({ paiement: { montant: 2_520_001, moyen: 'ESPECES' } }),
          NOW,
        ),
      ),
    ).toEqual({
      code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
      status: 422,
      details: { resteDu: 2_520_000 },
    });
  });
});

describe('PurchasesService.list et get', () => {
  it('liste avec ce qui est payé, le reste dû et les états', async () => {
    const page = await new PurchasesService(new FakeRepository()).list(
      admin,
      Object.assign(new ListPurchasesQueryDto(), {}),
    );

    expect(page.items[0]).toMatchObject({
      numero: 'ACH-0001',
      totalMarchandise: 2_520_000,
      paye: 500_000,
      resteDu: 2_020_000,
      statutPaiement: 'PARTIEL',
      statutReception: 'EN_ATTENTE',
    });
  });

  it('transmet les filtres, la période et la pagination', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).list(
      admin,
      Object.assign(new ListPurchasesQueryDto(), {
        search: 'savon',
        supplierId: 's1',
        statutPaiement: 'NON_PAYE' as const,
        statutReception: 'PARTIEL' as const,
        from: '2026-11-01',
        to: '2026-11-30',
        page: 2,
        limit: 10,
        sortOrder: 'asc' as const,
      }),
    );

    expect(repository.filters).toEqual({
      search: 'savon',
      supplierId: 's1',
      statutPaiement: 'NON_PAYE',
      statutReception: 'PARTIEL',
      from: '2026-11-01',
      to: '2026-11-30',
      sortOrder: 'asc',
      skip: 10,
      take: 10,
    });
  });

  it('un achat inconnu ou d’une autre boutique : 404', async () => {
    await expect(
      new PurchasesService(new FakeRepository(null)).get(admin, 'zz'),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('PurchasesService.update', () => {
  const change = (partial: Partial<UpdatePurchaseDto> = {}) =>
    Object.assign(new UpdatePurchaseDto(), { lignes: [line()], ...partial });

  it('remplace les lignes et recalcule le total tant que rien n’est reçu', async () => {
    const repository = new FakeRepository();

    await new PurchasesService(repository).update(
      admin,
      'a1',
      change({ lignes: [line({ nbConditionnements: 5 })] }),
    );

    expect(repository.replaced).toMatchObject({
      totalMarchandise: 1_260_000n,
      supplierId: null,
      userId: 'u1',
    });
    expect(repository.replaced?.lignes).toHaveLength(1);
  });

  it('refuse un achat déjà reçu', async () => {
    const received = detail({
      receptions: [{ id: 'r1', date: '2026-12-03', frais: 0n, lignes: [] }],
    });
    const repository = new FakeRepository(received);

    expect(
      await failure(
        new PurchasesService(repository).update(admin, 'a1', change()),
      ),
    ).toMatchObject({ code: ErrorCode.PURCHASE_NOT_EDITABLE, status: 409 });
    expect(repository.replaced).toBeUndefined();
  });

  it('refuse un total sous ce qui est déjà payé', async () => {
    const paid = detail({
      paiements: [
        { id: 'y1', montant: 2_000_000n, moyen: 'ESPECES', occurredAt: NOW },
      ],
    });
    const repository = new FakeRepository(paid);

    expect(
      await failure(
        new PurchasesService(repository).update(
          admin,
          'a1',
          change({ lignes: [line({ nbConditionnements: 1 })] }),
        ),
      ),
    ).toMatchObject({ code: ErrorCode.PURCHASE_NOT_EDITABLE });
  });

  it('achat inconnu : 404', async () => {
    await expect(
      new PurchasesService(new FakeRepository(null)).update(
        admin,
        'a1',
        change(),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
