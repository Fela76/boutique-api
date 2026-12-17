import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isAppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { AnomaliesService } from '../anomalies/anomalies.service';
import { ResolveAnomalyDto } from '../anomalies/dto/anomaly.dto';
import { BoutiqueService } from '../boutique/boutique.service';
import { UpdateBoutiqueDto } from '../boutique/dto/boutique.dto';
import {
  CancelExpenseDto,
  UpdateExpenseDto,
} from '../expenses/dto/expense.dto';
import { ExpensesService } from '../expenses/expenses.service';
import {
  RecordInventoryDto,
  SetCountDto,
} from '../inventories/dto/inventory.dto';
import { InventoriesService } from '../inventories/inventories.service';
import { ReverseMovementDto } from '../stock/dto/movement.dto';
import { StockMovementsService } from '../stock/stock-movements.service';
import type { PushOperationDto } from './dto/sync.dto';
import { describeConflicts, resolveChanges } from './sync-conflicts';
import { type Constructor, doneAt, parse } from './sync-parse';
import {
  SYNC_REPOSITORY,
  type ISyncRepository,
} from './repositories/sync-repository.interface';

const ADMIN_OPERATIONS = [
  'expense.update',
  'expense.cancel',
  'stock.reverse',
  'inventory.record',
  'inventory.count',
  'inventory.uncount',
  'inventory.validate',
  'inventory.abandon',
  'anomaly.resolve',
  'boutique.update',
] as const;
export type AdminOperationType = (typeof ADMIN_OPERATIONS)[number];

export function isAdminOperation(type: string): boolean {
  return (ADMIN_OPERATIONS as readonly string[]).includes(type);
}

/** Déjà fait ailleurs : le résultat voulu est atteint, l'opération est réussie. */
async function unlessDone(
  code: (typeof ErrorCode)[keyof typeof ErrorCode],
  work: () => Promise<unknown>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (!(isAppException(error) && error.code === code)) throw error;
  }
}

/**
 * Le reste de ce qui se fait sans Internet (étape 5) : dépenses modifiées ou annulées,
 * mouvements annulés, inventaires, « À vérifier » et réglages de la boutique.
 */
@Injectable()
export class SyncAdminHandlers {
  constructor(
    @Inject(SYNC_REPOSITORY) private readonly repository: ISyncRepository,
    private readonly expenses: ExpensesService,
    private readonly movements: StockMovementsService,
    private readonly inventories: InventoriesService,
    private readonly anomalies: AnomaliesService,
    private readonly boutique: BoutiqueService,
  ) {}

  async apply(
    user: AuthenticatedUser,
    op: PushOperationDto & { type: AdminOperationType },
    now: Date,
  ): Promise<void> {
    const at = doneAt(op, now);
    const id = op.entityId;
    switch (op.type) {
      case 'expense.update':
        return this.updateExpense(user, op, now);
      case 'expense.cancel': {
        const dto = await parse(CancelExpenseDto, op.payload);
        return unlessDone(ErrorCode.EXPENSE_CANCELLED, () =>
          this.expenses.cancel(user, id, dto, at),
        );
      }
      case 'stock.reverse': {
        const dto = await parse(ReverseMovementDto, op.payload);
        return unlessDone(ErrorCode.MOVEMENT_ALREADY_REVERSED, () =>
          this.movements.reverse(user, id, dto, at),
        );
      }
      case 'inventory.record':
        return this.inventories.record(
          user,
          id,
          await parse(RecordInventoryDto, op.payload),
          at,
        );
      case 'inventory.count': {
        const { productId, ...rest } = op.payload;
        await this.inventories.setCount(
          user,
          id,
          productIdOf(productId),
          await parse(SetCountDto, rest),
          at,
        );
        return;
      }
      case 'inventory.uncount':
        return this.inventories.removeCount(
          user,
          id,
          productIdOf(op.payload['productId']),
        );
      case 'inventory.validate':
        await this.inventories.validate(user, id, at, { depuisComptage: true });
        return;
      case 'inventory.abandon':
        await this.inventories.abandon(user, id);
        return;
      case 'anomaly.resolve': {
        const dto = await parse(ResolveAnomalyDto, op.payload);
        return unlessDone(ErrorCode.ANOMALY_ALREADY_RESOLVED, () =>
          this.anomalies.resolve(user, id, dto, at),
        );
      }
      case 'boutique.update': {
        const dto = await this.resolve(user, op, now, {
          kind: 'boutique',
          id: user.boutiqueId,
          nom: 'Réglages de la boutique',
          cls: UpdateBoutiqueDto,
        });
        if (dto !== null) await this.boutique.update(user, dto);
        return;
      }
    }
  }

  private async updateExpense(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    const current = await this.repository.findEditable(
      user.boutiqueId,
      'expense',
      op.entityId,
    );
    if (current?.values['annulee'] === true) {
      // Annulée ailleurs entre-temps : elle le reste, et la modification est signalée.
      await this.repository.addAnomaly(user.boutiqueId, {
        type: 'MODIFICATION_CONCURRENTE',
        entityType: 'expense',
        entityId: op.entityId,
        message:
          'Une dépense modifiée sans Internet avait été annulée sur un autre appareil : la modification n’a pas été faite.',
      });
      return;
    }
    const dto = await this.resolve(user, op, now, {
      kind: 'expense',
      id: op.entityId,
      nom: 'Dépense',
      cls: UpdateExpenseDto,
    });
    if (dto !== null) await this.expenses.update(user, op.entityId, dto);
  }

  /** Les changements qui restent à faire, une fois départagés d'avec un autre appareil. */
  private async resolve<T extends object>(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
    target: {
      kind: 'expense' | 'boutique';
      id: string;
      nom: string;
      cls: Constructor<T>;
    },
  ): Promise<T | null> {
    const { avant, ...changes } = op.payload;
    const current = await this.repository.findEditable(
      user.boutiqueId,
      target.kind,
      target.id,
    );
    if (current === null) {
      throw new BadRequestException('Cette fiche est introuvable.');
    }
    const seen =
      typeof avant === 'object' && avant !== null
        ? (avant as Record<string, unknown>)
        : {};
    const resolution = resolveChanges(
      changes,
      seen,
      current.values,
      current.updatedAt.getTime() > doneAt(op, now).getTime(),
    );
    if (resolution.conflicts.length > 0) {
      await this.repository.addAnomaly(user.boutiqueId, {
        type: 'MODIFICATION_CONCURRENTE',
        entityType: target.kind,
        entityId: target.id,
        message: describeConflicts(target.nom, resolution.conflicts),
      });
    }
    if (Object.keys(resolution.changes).length === 0) return null;
    return parse(target.cls, resolution.changes);
  }
}

function productIdOf(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) {
    throw new BadRequestException('Produit invalide.');
  }
  return value;
}
