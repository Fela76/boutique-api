import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { SalesAdminService } from './sales-admin.service';
import { SalesController } from './sales.controller';
import type {
  CancelInput,
  CancelOutcome,
  ISalesAdminRepository,
  SaleListFilters,
} from './repositories/sales-admin-repository.interface';
import type { SalesService } from './sales.service';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;
const vendeur = {
  userId: 'u2',
  boutiqueId: 'b1',
  role: 'VENDEUR',
  deviceId: null,
} as AuthenticatedUser;

class FakeRepository implements ISalesAdminRepository {
  filters: SaleListFilters | undefined;
  cancelled: CancelInput | undefined;
  constructor(private readonly outcome: CancelOutcome = 'cancelled') {}
  list(_b: string, filters: SaleListFilters) {
    this.filters = filters;
    return Promise.resolve({ items: [], total: 0 });
  }
  summary(_b: string, filters: SaleListFilters) {
    this.filters = filters;
    return Promise.resolve({
      nombre: 2,
      total: 10_000n,
      encaisse: 7_000n,
      credit: 3_000n,
      remises: 500n,
    });
  }
  shopName() {
    return Promise.resolve('Chez Fodé');
  }
  cancel(_b: string, _id: string, input: CancelInput) {
    this.cancelled = input;
    return Promise.resolve(this.outcome);
  }
}

const sales = {
  get: () => Promise.resolve({ id: 'v1', statut: 'ANNULEE' }),
} as unknown as SalesService;

describe('SalesAdminService — lister', () => {
  it('le vendeur est limité à ses ventes, l’admin voit tout', async () => {
    const repository = new FakeRepository();
    const service = new SalesAdminService(repository, sales);
    const query = Object.assign(new (class {})(), {
      page: 1,
      limit: 20,
      skip: 0,
      sortBy: 'date' as const,
      sortOrder: 'desc' as const,
    });

    await service.list(vendeur, query);
    expect(repository.filters).toMatchObject({ userId: 'u2' });
    await service.list(admin, query);
    expect(repository.filters?.userId).toBeUndefined();
  });

  it('transmet période, recherche, produit et statut', async () => {
    const repository = new FakeRepository();
    const service = new SalesAdminService(repository, sales);

    await service.summary(admin, {
      from: '2026-12-02T00:00:00.000Z',
      to: '2026-12-02T23:59:59.999Z',
      search: 'savon',
      productId: 'p1',
      statut: 'VALIDEE',
    } as never);

    expect(repository.filters).toEqual({
      from: new Date('2026-12-02T00:00:00.000Z'),
      to: new Date('2026-12-02T23:59:59.999Z'),
      search: 'savon',
      productId: 'p1',
      statut: 'VALIDEE',
    });
  });

  it('le résumé donne les chiffres en nombres', async () => {
    const service = new SalesAdminService(new FakeRepository(), sales);

    await expect(service.summary(admin, {} as never)).resolves.toEqual({
      nombre: 2,
      total: 10_000,
      encaisse: 7_000,
      credit: 3_000,
      remises: 500,
    });
  });
});

describe('SalesAdminService — annuler (RG-11)', () => {
  it('l’admin annule avec un motif nettoyé', async () => {
    const repository = new FakeRepository();

    const result = await new SalesAdminService(repository, sales).cancel(
      admin,
      'v1',
      { motif: '  Erreur de saisie ' },
    );

    expect(repository.cancelled).toMatchObject({
      motif: 'Erreur de saisie',
      userId: 'u1',
    });
    expect(result).toMatchObject({ statut: 'ANNULEE' });
  });

  it('un vendeur ne peut pas annuler', async () => {
    const repository = new FakeRepository();

    await expect(
      new SalesAdminService(repository, sales).cancel(vendeur, 'v1', {
        motif: 'Erreur',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(repository.cancelled).toBeUndefined();
  });

  it('vente inconnue : 404 ; déjà annulée : SALE_ALREADY_CANCELLED (409)', async () => {
    await expect(
      new SalesAdminService(new FakeRepository('notFound'), sales).cancel(
        admin,
        'zz',
        { motif: 'Erreur' },
      ),
    ).rejects.toThrow(NotFoundException);
    await expect(
      new SalesAdminService(
        new FakeRepository('alreadyCancelled'),
        sales,
      ).cancel(admin, 'v1', { motif: 'Erreur' }),
    ).rejects.toMatchObject({
      code: ErrorCode.SALE_ALREADY_CANCELLED,
      status: 409,
    });
  });
});

describe('SalesController — permissions des ventes du jour', () => {
  it('lister : sales.read-own ; annuler : sales.cancel', () => {
    const reflector = new Reflector();
    const key = (name: keyof SalesController) =>
      reflector.get<string | undefined>(
        PERMISSION_KEY,
        SalesController.prototype[name],
      );

    expect(key('list')).toBe('sales.read-own');
    expect(key('summary')).toBe('sales.read-own');
    expect(key('cancel')).toBe('sales.cancel');
  });
});
