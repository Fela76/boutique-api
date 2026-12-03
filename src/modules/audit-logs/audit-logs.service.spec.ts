import { BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { recordAudit } from './audit-log';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';
import type { ListAuditLogsQueryDto } from './dto/audit-log.dto';
import type {
  AuditLogFilters,
  IAuditLogsRepository,
} from './repositories/audit-logs-repository.interface';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;

class FakeRepository implements IAuditLogsRepository {
  filters: AuditLogFilters | undefined;
  order: string | undefined;
  list(
    _b: string,
    filters: AuditLogFilters,
    _page: { skip: number; take: number },
    order: 'asc' | 'desc',
  ) {
    this.filters = filters;
    this.order = order;
    return Promise.resolve({
      items: [
        {
          id: 'a1',
          createdAt: new Date('2026-12-02T09:15:00.000Z'),
          action: 'sale.cancel',
          entityType: 'sale',
          entityId: 's1',
          auteur: 'Admin',
          appareil: 'A1',
          avant: { statut: 'VALIDEE' },
          apres: { statut: 'ANNULEE' },
        },
      ],
      total: 1,
    });
  }
}

const query = (extra: Partial<ListAuditLogsQueryDto> = {}) =>
  ({
    page: 1,
    limit: 20,
    skip: 0,
    sortOrder: 'desc',
    ...extra,
  }) as ListAuditLogsQueryDto;

describe('AuditLogsService', () => {
  it('rend les traces avec leur auteur, leur appareil, l’avant et l’après', async () => {
    const page = await new AuditLogsService(new FakeRepository()).list(
      admin,
      query(),
    );

    expect(page.items).toEqual([
      {
        id: 'a1',
        createdAt: '2026-12-02T09:15:00.000Z',
        action: 'sale.cancel',
        entityType: 'sale',
        entityId: 's1',
        auteur: 'Admin',
        appareil: 'A1',
        avant: { statut: 'VALIDEE' },
        apres: { statut: 'ANNULEE' },
      },
    ]);
  });

  it('transmet les filtres, la période en jours entiers, et l’ordre', async () => {
    const repository = new FakeRepository();

    await new AuditLogsService(repository).list(
      admin,
      query({
        from: '2026-12-01',
        to: '2026-12-02',
        action: 'sale.cancel',
        entityType: 'sale',
        entityId: 's1',
        userId: 'u1',
        sortOrder: 'asc',
      }),
    );

    expect(repository.filters).toEqual({
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-02T23:59:59.999Z'),
      action: 'sale.cancel',
      entityType: 'sale',
      entityId: 's1',
      userId: 'u1',
    });
    expect(repository.order).toBe('asc');
  });

  it('une période à l’envers est refusée', async () => {
    await expect(
      new AuditLogsService(new FakeRepository()).list(
        admin,
        query({ from: '2026-12-10', to: '2026-12-01' }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('la lecture exige reports.read (admin)', () => {
    expect(
      new Reflector().get<string | undefined>(
        PERMISSION_KEY,
        AuditLogsController.prototype.list,
      ),
    ).toBe('reports.read');
  });
});

describe('recordAudit', () => {
  it('écrit la trace dans la transaction donnée, sans champ vide inutile', async () => {
    const create = jest.fn().mockResolvedValue({});
    const tx = { auditLog: { create } } as unknown as Prisma.TransactionClient;

    await recordAudit(tx, {
      boutiqueId: 'b1',
      userId: 'u1',
      action: 'sale.create',
      entityType: 'sale',
      entityId: 's1',
      apres: { total: 7_500 },
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        boutiqueId: 'b1',
        userId: 'u1',
        deviceId: null,
        action: 'sale.create',
        entityType: 'sale',
        entityId: 's1',
        apres: { total: 7_500 },
      },
    });
  });

  it('une opération du système n’a pas d’auteur', async () => {
    const create = jest
      .fn<
        Promise<object>,
        [{ data: { userId: string | null; deviceId: string | null } }]
      >()
      .mockResolvedValue({});
    const tx = { auditLog: { create } } as unknown as Prisma.TransactionClient;

    await recordAudit(tx, {
      boutiqueId: 'b1',
      userId: null,
      deviceId: 'd1',
      action: 'x',
      entityType: 'y',
      entityId: 'z',
    });

    const written = create.mock.calls[0]?.[0].data;
    expect(written?.userId).toBeNull();
    expect(written?.deviceId).toBe('d1');
  });
});
