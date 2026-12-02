import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission } from '../../common/access/permission-catalog';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { CreateReceptionDto, ReceptionLineInputDto } from './dto/reception.dto';
import { PurchasesService } from './purchases.service';
import { ReceptionsController } from './receptions.controller';
import { ReceptionsService } from './receptions.service';
import type {
  IReceptionsRepository,
  ReceiveInput,
  ReceiveOutcome,
} from './repositories/receptions-repository.interface';

const NOW = new Date('2026-12-02T10:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: 'd1',
} as unknown as AuthenticatedUser;

class FakeRepository implements IReceptionsRepository {
  received: { purchaseId: string; input: ReceiveInput } | undefined;
  constructor(
    private readonly outcome: ReceiveOutcome = {
      kind: 'received',
      receptionId: 'r1',
    },
  ) {}

  receive(_boutiqueId: string, purchaseId: string, input: ReceiveInput) {
    this.received = { purchaseId, input };
    return Promise.resolve(this.outcome);
  }
}

const purchases = {
  get: () => Promise.resolve({ id: 'a1', numero: 'ACH-0001' }),
} as unknown as PurchasesService;

const line = (partial: Partial<ReceptionLineInputDto> = {}) =>
  Object.assign(new ReceptionLineInputDto(), {
    purchaseItemId: 'i1',
    quantite: 144,
    ...partial,
  });
const dto = (partial: Partial<CreateReceptionDto> = {}) =>
  Object.assign(new CreateReceptionDto(), { lignes: [line()], ...partial });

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

describe('ReceptionsService.receive', () => {
  it('transmet les lignes, la date du jour et zéro frais par défaut, au nom de l’utilisateur', async () => {
    const repository = new FakeRepository();

    const result = await new ReceptionsService(repository, purchases).receive(
      admin,
      'a1',
      dto({
        lignes: [
          line({ datePeremption: '2027-03-31' }),
          line({ purchaseItemId: 'i2', quantite: 6 }),
        ],
      }),
      NOW,
    );

    expect(result).toMatchObject({ numero: 'ACH-0001' });
    expect(repository.received).toEqual({
      purchaseId: 'a1',
      input: {
        date: '2026-12-02',
        frais: 0,
        lignes: [
          { purchaseItemId: 'i1', quantite: 144, datePeremption: '2027-03-31' },
          { purchaseItemId: 'i2', quantite: 6, datePeremption: null },
        ],
        userId: 'u1',
        deviceId: 'd1',
        now: NOW,
      },
    });
  });

  it('garde la date et les frais donnés', async () => {
    const repository = new FakeRepository();

    await new ReceptionsService(repository, purchases).receive(
      admin,
      'a1',
      dto({ date: '2026-11-30', frais: 14_400 }),
      NOW,
    );

    expect(repository.received?.input).toMatchObject({
      date: '2026-11-30',
      frais: 14_400,
    });
  });

  it('une ligne répétée est refusée avant tout', async () => {
    const repository = new FakeRepository();

    await expect(
      new ReceptionsService(repository, purchases).receive(
        admin,
        'a1',
        dto({ lignes: [line(), line()] }),
        NOW,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(repository.received).toBeUndefined();
  });

  it('trop reçu : RECEPTION_EXCEEDS_ORDERED avec ce qui reste', async () => {
    const service = new ReceptionsService(
      new FakeRepository({
        kind: 'exceeds',
        purchaseItemId: 'i1',
        restant: 96,
        nom: 'Savon Lux',
      }),
      purchases,
    );

    expect(await failure(service.receive(admin, 'a1', dto(), NOW))).toEqual({
      code: ErrorCode.RECEPTION_EXCEEDS_ORDERED,
      status: 422,
      details: { restant: 96, purchaseItemId: 'i1' },
    });
  });

  it('une unité entière refuse une décimale : DECIMAL_NOT_ALLOWED', async () => {
    const service = new ReceptionsService(
      new FakeRepository({ kind: 'decimal', unit: 'pièce' }),
      purchases,
    );

    expect(await failure(service.receive(admin, 'a1', dto(), NOW))).toEqual({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: 422,
      details: { unit: 'pièce' },
    });
  });

  it('achat inconnu : 404 ; ligne étrangère à l’achat : 400', async () => {
    await expect(
      new ReceptionsService(
        new FakeRepository({ kind: 'notFound' }),
        purchases,
      ).receive(admin, 'zz', dto(), NOW),
    ).rejects.toThrow(NotFoundException);
    await expect(
      new ReceptionsService(
        new FakeRepository({ kind: 'unknownLine', purchaseItemId: 'x' }),
        purchases,
      ).receive(admin, 'a1', dto(), NOW),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('ReceptionsController — permissions', () => {
  it('recevoir exige purchases.manage : admin oui, vendeur non', () => {
    expect(
      new Reflector().get<string | undefined>(
        PERMISSION_KEY,
        ReceptionsController.prototype.receive,
      ),
    ).toBe('purchases.manage');
    expect(hasPermission('ADMIN', 'purchases.manage')).toBe(true);
    expect(hasPermission('VENDEUR', 'purchases.manage')).toBe(false);
  });
});
