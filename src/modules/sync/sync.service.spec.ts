import {
  BadRequestException,
  HttpStatus,
  InternalServerErrorException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { PushOperationDto } from './dto/sync.dto';
import type {
  ClaimInput,
  ISyncRepository,
  StoredOperation,
  StoredStatus,
  SyncUser,
} from './repositories/sync-repository.interface';
import { SyncController } from './sync.controller';
import { OPERATION_PERMISSIONS, type SyncHandlers } from './sync-handlers';
import { SyncService } from './sync.service';

const now = new Date('2026-12-02T10:00:00.000Z');
const vendeur = {
  userId: 'u2',
  sessionId: 's',
  boutiqueId: 'b1',
  role: 'VENDEUR',
  deviceId: 'd1',
  mustChangePassword: false,
} as AuthenticatedUser;
const admin = { ...vendeur, userId: 'u1', role: 'ADMIN' } as AuthenticatedUser;

const op = (over: Partial<PushOperationDto> = {}): PushOperationDto => ({
  opId: 'op1',
  type: 'sale.create',
  entityId: 'e1',
  occurredAt: now.toISOString(),
  payload: {},
  ...over,
});

class FakeRepository implements ISyncRepository {
  findEditable = () => Promise.resolve(null);
  findCreatedName = () => Promise.resolve(null);
  finished: { opId: string; statut: StoredStatus; erreur: string | null }[] =
    [];
  released: string[] = [];
  claims: ClaimInput[] = [];
  touched = false;
  constructor(
    private readonly known: StoredOperation | null = null,
    private readonly flagged = false,
    private readonly users: Record<string, SyncUser> = {},
  ) {}
  claim(input: ClaimInput) {
    this.claims.push(input);
    return Promise.resolve(
      this.known === null
        ? ({ kind: 'claimed' } as const)
        : ({ kind: 'known', operation: this.known } as const),
    );
  }
  finish(
    _b: string,
    opId: string,
    statut: StoredStatus,
    erreur: string | null,
  ) {
    this.finished.push({ opId, statut, erreur });
    return Promise.resolve();
  }
  release(_b: string, opId: string) {
    this.released.push(opId);
    return Promise.resolve();
  }
  findUser(_b: string, userId: string) {
    return Promise.resolve(this.users[userId] ?? null);
  }
  hasOpenAnomaly() {
    return Promise.resolve(this.flagged);
  }
  addAnomaly() {
    return Promise.resolve();
  }
  saleNumero() {
    return Promise.resolve(null);
  }
  touchDevice() {
    this.touched = true;
    return Promise.resolve();
  }
}

function build(
  repository: ISyncRepository,
  apply = jest.fn().mockResolvedValue(undefined),
) {
  const handlers = {
    apply,
    entityIdsOf: (o: PushOperationDto) => [o.entityId],
  } as unknown as SyncHandlers;
  return { service: new SyncService(repository, handlers), apply };
}

describe('SyncService.push', () => {
  it('applique l’opération et note le résultat ; la date de synchro de l’appareil est mise à jour', async () => {
    const repository = new FakeRepository();
    const { service, apply } = build(repository);

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats).toEqual([
      {
        opId: 'op1',
        statut: 'APPLIQUEE',
        erreur: null,
        code: null,
        numero: null,
      },
    ]);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(repository.finished).toEqual([
      { opId: 'op1', statut: 'APPLIQUEE', erreur: null },
    ]);
    expect(repository.touched).toBe(true);
  });

  it('une anomalie laissée par l’opération : A_VERIFIER', async () => {
    const { service } = build(new FakeRepository(null, true));

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats[0]?.statut).toBe('A_VERIFIER');
  });

  it('une opération déjà reçue n’est pas refaite : on renvoie son résultat (SYN-02)', async () => {
    const known: StoredOperation = {
      opId: 'op1',
      statut: 'A_VERIFIER',
      erreur: null,
      enCours: false,
      recuAt: now,
    };
    const { service, apply } = build(new FakeRepository(known));

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats[0]).toMatchObject({ statut: 'A_VERIFIER' });
    expect(apply).not.toHaveBeenCalled();
  });

  it('une opération en cours de traitement ailleurs : EN_ATTENTE, à renvoyer', async () => {
    const known: StoredOperation = {
      opId: 'op1',
      statut: 'A_VERIFIER',
      erreur: null,
      enCours: true,
      recuAt: now,
    };
    const { service, apply } = build(new FakeRepository(known));

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats[0]?.statut).toBe('EN_ATTENTE');
    expect(apply).not.toHaveBeenCalled();
  });

  it('un refus métier est définitif (REJETEE) avec son motif et son code', async () => {
    const repository = new FakeRepository();
    const { service } = build(
      repository,
      jest.fn().mockRejectedValue(
        new AppException({
          code: ErrorCode.DISCOUNT_ABOVE_LIMIT,
          status: HttpStatus.FORBIDDEN,
          message: 'Remise trop haute.',
        }),
      ),
    );

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats[0]).toEqual({
      opId: 'op1',
      statut: 'REJETEE',
      erreur: 'Remise trop haute.',
      code: 'DISCOUNT_ABOVE_LIMIT',
    });
    expect(repository.finished[0]?.statut).toBe('REJETEE');
  });

  it('une erreur de validation est dite en clair', async () => {
    const { service } = build(
      new FakeRepository(),
      jest.fn().mockRejectedValue(new BadRequestException(['a', 'b'])),
    );

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats[0]).toMatchObject({ statut: 'REJETEE', erreur: 'a ; b' });
  });

  it('une panne passagère libère la réservation et se rejoue (EN_ATTENTE)', async () => {
    const repository = new FakeRepository();
    const { service } = build(
      repository,
      jest
        .fn()
        .mockRejectedValue(new InternalServerErrorException('base coupée')),
    );

    const { resultats } = await service.push(
      vendeur,
      { operations: [op()] },
      now,
    );

    expect(resultats[0]?.statut).toBe('EN_ATTENTE');
    expect(repository.released).toEqual(['op1']);
    expect(repository.finished).toEqual([]);
  });

  it('une panne sur une opération retient les suivantes : un paiement ne passe pas avant son achat', async () => {
    const repository = new FakeRepository();
    const apply = jest
      .fn()
      .mockRejectedValueOnce(new InternalServerErrorException('base coupée'))
      .mockResolvedValue(undefined);
    const { service } = build(repository, apply);

    const { resultats } = await service.push(
      admin,
      {
        operations: [
          op({ opId: 'achat', type: 'purchase.create' }),
          op({ opId: 'paiement', type: 'purchase.payment' }),
          op({ opId: 'reception', type: 'purchase.receive' }),
        ],
      },
      now,
    );

    expect(resultats.map((r) => [r.opId, r.statut])).toEqual([
      ['achat', 'EN_ATTENTE'],
      ['paiement', 'EN_ATTENTE'],
      ['reception', 'EN_ATTENTE'],
    ]);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(repository.finished).toEqual([]);
  });

  it('un vendeur ne peut pas envoyer les opérations d’un autre, ni annuler (SYN-10)', async () => {
    const { service, apply } = build(new FakeRepository());

    const { resultats } = await service.push(
      vendeur,
      {
        operations: [
          op({ opId: 'a', userId: 'u1' }),
          op({ opId: 'b', type: 'sale.cancel' }),
        ],
      },
      now,
    );

    expect(resultats.map((r) => r.statut)).toEqual(['REJETEE', 'REJETEE']);
    expect(apply).not.toHaveBeenCalled();
  });

  it('l’admin envoie l’opération d’un vendeur : elle est appliquée en son nom', async () => {
    const repository = new FakeRepository(null, false, {
      u2: { id: 'u2', role: 'VENDEUR', actif: true },
    });
    const { service, apply } = build(repository);

    await service.push(admin, { operations: [op({ userId: 'u2' })] }, now);

    expect(apply).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u2',
        role: 'VENDEUR',
      }),
      expect.anything(),
      expect.anything(),
    );
  });

  it('un utilisateur inconnu ou désactivé : REJETEE', async () => {
    const { service } = build(
      new FakeRepository(null, false, {
        u3: { id: 'u3', role: 'VENDEUR', actif: false },
      }),
    );

    const { resultats } = await service.push(
      admin,
      {
        operations: [
          op({ opId: 'a', userId: 'u3' }),
          op({ opId: 'b', userId: 'zz' }),
        ],
      },
      now,
    );

    expect(resultats.map((r) => r.statut)).toEqual(['REJETEE', 'REJETEE']);
  });
});

describe('permissions de la synchronisation', () => {
  it('la route exige sync.push ; chaque type d’opération a sa permission', () => {
    expect(
      new Reflector().get<string | undefined>(
        PERMISSION_KEY,
        SyncController.prototype.push,
      ),
    ).toBe('sync.push');
    expect(OPERATION_PERMISSIONS['sale.cancel']).toBe('sales.cancel');
    expect(OPERATION_PERMISSIONS['customer.payment']).toBe(
      'customers.payments',
    );
    expect(OPERATION_PERMISSIONS['sale.create']).toBe('sales.create');
  });
});
