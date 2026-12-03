import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { SalesAdminService } from '../sales/sales-admin.service';
import type { StockOperationsService } from '../stock/stock-operations.service';
import { AnomaliesController } from './anomalies.controller';
import { AnomaliesService } from './anomalies.service';
import type {
  AnomalyProduct,
  AnomalyRow,
  AnomalySale,
  IAnomaliesRepository,
} from './repositories/anomalies-repository.interface';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;

const row = (over: Partial<AnomalyRow> = {}): AnomalyRow => ({
  id: 'a1',
  type: 'STOCK_NEGATIF',
  entityType: 'sale',
  entityId: 's1',
  message: 'Stock négatif après la vente : Savon (-2).',
  resolu: false,
  resoluLe: null,
  createdAt: new Date('2026-12-02T09:00:00.000Z'),
  ...over,
});

const sale: AnomalySale = {
  id: 's1',
  numero: 'W-000001',
  statut: 'VALIDEE',
  total: 7_500n,
  vendeur: 'Aminata',
  client: null,
  occurredAt: new Date('2026-12-02T08:55:00.000Z'),
};
const products: AnomalyProduct[] = [
  { productId: 'p1', nom: 'Savon Lux', stock: -2 },
];

class FakeRepository implements IAnomaliesRepository {
  resolved: string | undefined;
  constructor(private readonly stored: AnomalyRow | null = row()) {}
  list() {
    return Promise.resolve({
      items: this.stored === null ? [] : [this.stored],
      total: 1,
    });
  }
  countOpen() {
    return Promise.resolve(3);
  }
  findById() {
    return Promise.resolve(this.stored);
  }
  salesOf() {
    return Promise.resolve([sale]);
  }
  productsOf() {
    return Promise.resolve(new Map([['s1', products]]));
  }
  resolve(id: string) {
    this.resolved = id;
    return Promise.resolve(true);
  }
}

function build(repository: IAnomaliesRepository) {
  const correct = jest.fn().mockResolvedValue({});
  const cancel = jest.fn().mockResolvedValue({});
  const service = new AnomaliesService(
    repository,
    { correct } as unknown as StockOperationsService,
    { cancel } as unknown as SalesAdminService,
  );
  return { service, correct, cancel };
}

describe('AnomaliesService', () => {
  it('la liste donne la raison, la vente et le stock actuel de ses produits', async () => {
    const { service } = build(new FakeRepository());

    const page = await service.list(admin, {
      page: 1,
      limit: 20,
      skip: 0,
    } as never);

    expect(page.items[0]).toMatchObject({
      type: 'STOCK_NEGATIF',
      vente: { numero: 'W-000001', total: 7_500, vendeur: 'Aminata' },
      produits: [{ nom: 'Savon Lux', stock: -2 }],
    });
  });

  it('le résumé : combien sont à vérifier', async () => {
    await expect(
      build(new FakeRepository()).service.summary(admin),
    ).resolves.toEqual({
      aVerifier: 3,
    });
  });

  it('ACCEPTER : marque vérifiée, sans toucher au stock ni à la vente', async () => {
    const repository = new FakeRepository();
    const { service, correct, cancel } = build(repository);

    await service.resolve(admin, 'a1', { action: 'ACCEPTER' });

    expect(repository.resolved).toBe('a1');
    expect(correct).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('CORRIGER_STOCK : recompte le produit (motif comptage) puis marque vérifiée', async () => {
    const repository = new FakeRepository();
    const { service, correct } = build(repository);

    await service.resolve(admin, 'a1', {
      action: 'CORRIGER_STOCK',
      productId: 'p1',
      quantiteComptee: 12,
    });

    expect(correct).toHaveBeenCalledWith(
      admin,
      { productId: 'p1', quantiteComptee: 12, motif: 'COMPTAGE' },
      expect.any(Date),
    );
    expect(repository.resolved).toBe('a1');
  });

  it('CORRIGER_STOCK sans produit ou quantité, ou un produit hors de la vente : 400, rien n’est fait', async () => {
    const repository = new FakeRepository();
    const { service, correct } = build(repository);

    await expect(
      service.resolve(admin, 'a1', { action: 'CORRIGER_STOCK' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.resolve(admin, 'a1', {
        action: 'CORRIGER_STOCK',
        productId: 'autre',
        quantiteComptee: 1,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(correct).not.toHaveBeenCalled();
    expect(repository.resolved).toBeUndefined();
  });

  it('ANNULER_VENTE : annule la vente avec la note, puis marque vérifiée', async () => {
    const repository = new FakeRepository();
    const { service, cancel } = build(repository);

    await service.resolve(admin, 'a1', {
      action: 'ANNULER_VENTE',
      note: ' Doublon ',
    });

    expect(cancel).toHaveBeenCalledWith(
      admin,
      's1',
      { motif: 'Doublon' },
      expect.any(Date),
    );
    expect(repository.resolved).toBe('a1');
  });

  it('déjà traitée : ANOMALY_ALREADY_RESOLVED (409) ; inconnue : 404', async () => {
    await expect(
      build(new FakeRepository(row({ resolu: true }))).service.resolve(
        admin,
        'a1',
        {
          action: 'ACCEPTER',
        },
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.ANOMALY_ALREADY_RESOLVED,
      status: 409,
    });
    await expect(
      build(new FakeRepository(null)).service.resolve(admin, 'zz', {
        action: 'ACCEPTER',
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('AnomaliesController — permissions', () => {
  it('tout exige anomalies.manage', () => {
    const reflector = new Reflector();
    for (const name of ['list', 'summary', 'get', 'resolve'] as const) {
      expect(
        reflector.get<string | undefined>(
          PERMISSION_KEY,
          AnomaliesController.prototype[name],
        ),
      ).toBe('anomalies.manage');
    }
  });
});
