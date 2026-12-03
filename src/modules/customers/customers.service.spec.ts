import { NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import type {
  CustomerPaymentInput,
  CustomerRow,
  ICustomersRepository,
  PayCustomerOutcome,
} from './repositories/customers-repository.interface';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;

const row = (over: Partial<CustomerRow> = {}): CustomerRow => ({
  id: 'c1',
  nom: 'Mariam Camara',
  telephone: '622 11 22 33',
  quartier: null,
  adresse: null,
  observations: null,
  actif: true,
  dette: 5_000n,
  ventes: 2,
  createdAt: new Date('2026-12-01T09:00:00.000Z'),
  ...over,
});

class FakeRepository implements ICustomersRepository {
  created: unknown;
  paid: CustomerPaymentInput | undefined;
  constructor(
    private readonly stored: CustomerRow | null = null,
    private readonly duplicate: { id: string; nom: string } | null = null,
    private readonly outcome: PayCustomerOutcome = { kind: 'paid' },
  ) {}
  list() {
    return Promise.resolve({ items: [row()], total: 1 });
  }
  summary() {
    return Promise.resolve({ totalDette: 5_000n, avecDette: 1 });
  }
  findById() {
    return Promise.resolve(this.stored);
  }
  findByPhone() {
    return Promise.resolve(this.duplicate);
  }
  create(_b: string, input: { id: string; nom: string }) {
    this.created = input;
    return Promise.resolve(row({ id: input.id, nom: input.nom }));
  }
  update() {
    return Promise.resolve(this.stored);
  }
  history() {
    return Promise.resolve({ ventes: [], paiements: [] });
  }
  pay(_b: string, _c: string, input: CustomerPaymentInput) {
    this.paid = input;
    return Promise.resolve(this.outcome);
  }
}

describe('CustomersService.create', () => {
  it('nettoie les textes et signale un doublon de téléphone sans bloquer', async () => {
    const repository = new FakeRepository(null, { id: 'c9', nom: 'Autre' });

    const dto = await new CustomersService(repository).create(admin, {
      nom: '  Mariam ',
      telephone: '622 11 22 33',
      quartier: '  ',
    });

    expect(repository.created).toMatchObject({ nom: 'Mariam', quartier: null });
    expect(dto.doublon).toEqual({ id: 'c9', nom: 'Autre' });
  });

  it('rejouer la création (même id) renvoie le client, sans doublon ni nouvelle écriture', async () => {
    const repository = new FakeRepository(row());

    const dto = await new CustomersService(repository).create(admin, {
      id: 'c1',
      nom: 'Mariam Camara',
    });

    expect(repository.created).toBeUndefined();
    expect(dto).toMatchObject({ id: 'c1', doublon: null, dette: 5_000 });
  });
});

describe('CustomersService.pay (RG-19)', () => {
  it('enregistre un remboursement et renvoie le client', async () => {
    const repository = new FakeRepository(row({ dette: 2_000n }));

    const result = await new CustomersService(repository).pay(admin, 'c1', {
      montant: 3_000,
      moyen: 'ORANGE_MONEY',
    });

    expect(repository.paid).toMatchObject({
      montant: 3_000n,
      moyen: 'ORANGE_MONEY',
      userId: 'u1',
    });
    expect(result.client.dette).toBe(2_000);
    expect(result.paiement).toMatchObject({
      montant: 3_000,
      moyen: 'ORANGE_MONEY',
    });
  });

  it('au-dessus de la dette : PAYMENT_EXCEEDS_DEBT avec le reste dû exact', async () => {
    const service = new CustomersService(
      new FakeRepository(row(), null, { kind: 'exceeds', resteDu: 5_000n }),
    );

    const error = await service
      .pay(admin, 'c1', { montant: 6_000, moyen: 'ESPECES' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppException);
    expect(error).toMatchObject({
      code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
      details: { resteDu: 5_000 },
    });
  });

  it('client inconnu : 404', async () => {
    const service = new CustomersService(
      new FakeRepository(null, null, { kind: 'notFound' }),
    );

    await expect(
      service.pay(admin, 'zz', { montant: 1, moyen: 'ESPECES' }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('CustomersController — permissions', () => {
  it('créer : customers.create ; lire et modifier : customers.read ; rembourser : customers.payments', () => {
    const reflector = new Reflector();
    const key = (name: keyof CustomersController) =>
      reflector.get<string | undefined>(
        PERMISSION_KEY,
        CustomersController.prototype[name],
      );

    expect(key('create')).toBe('customers.create');
    expect(key('list')).toBe('customers.read');
    expect(key('summary')).toBe('customers.read');
    expect(key('get')).toBe('customers.read');
    expect(key('update')).toBe('customers.read');
    expect(key('pay')).toBe('customers.payments');
  });
});
