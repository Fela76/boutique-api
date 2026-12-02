import { NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { SuppliersService } from '../suppliers/suppliers.service';
import { CreatePaymentDto } from './dto/payment.dto';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import type {
  IPaymentsRepository,
  PayPurchaseOutcome,
  PaymentInput,
  PaySupplierOutcome,
} from './repositories/payments-repository.interface';
import type { PurchasesService } from './purchases.service';

const NOW = new Date('2026-12-02T10:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: 'd1',
} as unknown as AuthenticatedUser;

class FakeRepository implements IPaymentsRepository {
  purchase: { purchaseId: string; input: PaymentInput } | undefined;
  supplier: { supplierId: string; input: PaymentInput } | undefined;
  constructor(
    private readonly onPurchase: PayPurchaseOutcome = { kind: 'paid' },
    private readonly onSupplier: PaySupplierOutcome = {
      kind: 'paid',
      repartition: [],
    },
  ) {}

  payPurchase(_b: string, purchaseId: string, input: PaymentInput) {
    this.purchase = { purchaseId, input };
    return Promise.resolve(this.onPurchase);
  }

  paySupplier(_b: string, supplierId: string, input: PaymentInput) {
    this.supplier = { supplierId, input };
    return Promise.resolve(this.onSupplier);
  }
}

const purchases = {
  get: () => Promise.resolve({ id: 'a1', resteDu: 0 }),
} as unknown as PurchasesService;
const suppliers = {
  get: () => Promise.resolve({ id: 's1', dette: 0 }),
} as unknown as SuppliersService;

const dto = (partial: Partial<CreatePaymentDto> = {}) =>
  Object.assign(new CreatePaymentDto(), {
    montant: 400_000,
    moyen: 'ORANGE_MONEY',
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

describe('PaymentsService.payPurchase', () => {
  it('enregistre le paiement au nom de l’utilisateur et rend l’achat', async () => {
    const repository = new FakeRepository();

    const result = await new PaymentsService(
      repository,
      purchases,
      suppliers,
    ).payPurchase(admin, 'a1', dto(), NOW);

    expect(result).toMatchObject({ id: 'a1' });
    expect(repository.purchase).toEqual({
      purchaseId: 'a1',
      input: {
        montant: 400_000n,
        moyen: 'ORANGE_MONEY',
        userId: 'u1',
        deviceId: 'd1',
        now: NOW,
      },
    });
  });

  it('plus que le reste dû : PAYMENT_EXCEEDS_DEBT avec le reste dû exact', async () => {
    const service = new PaymentsService(
      new FakeRepository({ kind: 'exceeds', resteDu: 250_000n }),
      purchases,
      suppliers,
    );

    expect(await failure(service.payPurchase(admin, 'a1', dto(), NOW))).toEqual(
      {
        code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
        status: 422,
        details: { resteDu: 250_000 },
      },
    );
  });

  it('achat inconnu ou d’une autre boutique : 404', async () => {
    const service = new PaymentsService(
      new FakeRepository({ kind: 'notFound' }),
      purchases,
      suppliers,
    );

    await expect(service.payPurchase(admin, 'zz', dto(), NOW)).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('PaymentsService.paySupplier', () => {
  it('rend le fournisseur à jour et la répartition en nombres', async () => {
    const repository = new FakeRepository(
      { kind: 'paid' },
      {
        kind: 'paid',
        repartition: [
          { purchaseId: 'a1', numero: 'ACH-0001', montant: 70_000n },
          { purchaseId: 'a2', numero: 'ACH-0002', montant: 80_000n },
        ],
      },
    );

    const result = await new PaymentsService(
      repository,
      purchases,
      suppliers,
    ).paySupplier(admin, 's1', dto({ montant: 150_000 }), NOW);

    expect(result.fournisseur).toMatchObject({ id: 's1' });
    expect(result.repartition).toEqual([
      { purchaseId: 'a1', numero: 'ACH-0001', montant: 70_000 },
      { purchaseId: 'a2', numero: 'ACH-0002', montant: 80_000 },
    ]);
    expect(repository.supplier?.input.montant).toBe(150_000n);
  });

  it('plus que la dette : PAYMENT_EXCEEDS_DEBT avec la dette exacte', async () => {
    const service = new PaymentsService(
      new FakeRepository(
        { kind: 'paid' },
        { kind: 'exceeds', resteDu: 420_000n },
      ),
      purchases,
      suppliers,
    );

    expect(await failure(service.paySupplier(admin, 's1', dto(), NOW))).toEqual(
      {
        code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
        status: 422,
        details: { resteDu: 420_000 },
      },
    );
  });

  it('fournisseur inconnu : 404', async () => {
    const service = new PaymentsService(
      new FakeRepository({ kind: 'paid' }, { kind: 'notFound' }),
      purchases,
      suppliers,
    );

    await expect(service.paySupplier(admin, 'zz', dto(), NOW)).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('PaymentsController — permissions', () => {
  it('payer un achat ou un fournisseur exige suppliers.manage : admin oui, vendeur non', () => {
    const reflector = new Reflector();
    for (const method of ['payPurchase', 'paySupplier'] as const) {
      expect(
        reflector.get<string | undefined>(
          PERMISSION_KEY,
          PaymentsController.prototype[method],
        ),
      ).toBe('suppliers.manage');
    }
    expect(hasPermission('ADMIN', 'suppliers.manage')).toBe(true);
    expect(hasPermission('VENDEUR', 'suppliers.manage')).toBe(false);
  });
});
