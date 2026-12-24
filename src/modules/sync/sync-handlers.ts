import { Inject, Injectable } from '@nestjs/common';
import type { PermissionKey } from '../../common/access/permission-catalog';
import { ErrorCode } from '../../common/errors/error-code';
import { isAppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../types/auth';
import { CustomersService } from '../customers/customers.service';
import {
  CreateCustomerDto,
  CreateCustomerPaymentDto,
} from '../customers/dto/customer.dto';
import { CreateExpenseDto } from '../expenses/dto/expense.dto';
import { ExpensesService } from '../expenses/expenses.service';
import { CreatePaymentDto } from '../purchases/dto/payment.dto';
import { CreatePurchaseDto } from '../purchases/dto/purchase.dto';
import { CreateReceptionDto } from '../purchases/dto/reception.dto';
import { PaymentsService } from '../purchases/payments.service';
import { PurchasesService } from '../purchases/purchases.service';
import { ReceptionsService } from '../purchases/receptions.service';
import { CancelSaleDto } from '../sales/dto/sale-admin.dto';
import { OfflineSaleDto } from '../sales/dto/offline-sale.dto';
import { SalesAdminService } from '../sales/sales-admin.service';
import { SalesService } from '../sales/sales.service';
import {
  CreateCorrectionDto,
  CreateExitDto,
} from '../stock/dto/operations.dto';
import { StockOperationsService } from '../stock/stock-operations.service';
import type { PushOperationDto, SyncOperationType } from './dto/sync.dto';
import {
  type CatalogOperationType,
  SyncCatalogHandlers,
} from './sync-catalog-handlers';
import {
  type AdminOperationType,
  isAdminOperation,
  SyncAdminHandlers,
} from './sync-admin-handlers';
import {
  isQuickAddOperation,
  type QuickAddOperationType,
  SyncQuickAddHandlers,
} from './sync-quick-add-handlers';
import { doneAt, parse } from './sync-parse';
import {
  SYNC_REPOSITORY,
  type ISyncRepository,
} from './repositories/sync-repository.interface';

/** Ce que le rôle doit pouvoir faire pour qu'on applique l'opération (SYN-10). */
export const OPERATION_PERMISSIONS: Readonly<
  Record<SyncOperationType, PermissionKey>
> = {
  'sale.create': 'sales.create',
  'sale.cancel': 'sales.cancel',
  'customer.create': 'customers.create',
  'customer.payment': 'customers.payments',
  'product.create': 'products.write',
  'product.quick-create': 'products.quick-create',
  'product.update': 'products.write',
  'product.packagings': 'products.write',
  'customer.update': 'customers.read',
  'supplier.create': 'suppliers.manage',
  'supplier.update': 'suppliers.manage',
  'category.create': 'categories.write',
  'category.update': 'categories.write',
  'unit.create': 'units.write',
  'expense.update': 'expenses.manage',
  'expense.cancel': 'expenses.manage',
  'stock.reverse': 'stock.reverse',
  'inventory.record': 'inventories.manage',
  'inventory.count': 'inventories.manage',
  'inventory.uncount': 'inventories.manage',
  'inventory.validate': 'inventories.manage',
  'inventory.abandon': 'inventories.manage',
  'anomaly.resolve': 'anomalies.manage',
  'boutique.update': 'boutique.write',
  'stock.correction': 'stock.adjust',
  'stock.exit': 'stock.adjust',
  'stock.quick-add': 'stock.quick-add',
  'expense.create': 'expenses.manage',
  'purchase.create': 'purchases.manage',
  'purchase.receive': 'purchases.manage',
  'purchase.payment': 'suppliers.manage',
  'supplier.payment': 'suppliers.manage',
};

/**
 * Applique chaque type d'opération en appelant le même service que la route HTTP (ADR 0005) :
 * une seule implémentation des règles métier. Les ventes, clients et remboursements sont
 * idempotents par l'identifiant de l'objet ; les autres le sont par `op_id`.
 */
@Injectable()
export class SyncHandlers {
  constructor(
    @Inject(SYNC_REPOSITORY) private readonly repository: ISyncRepository,
    private readonly sales: SalesService,
    private readonly salesAdmin: SalesAdminService,
    private readonly customers: CustomersService,
    private readonly stock: StockOperationsService,
    private readonly purchases: PurchasesService,
    private readonly receptions: ReceptionsService,
    private readonly payments: PaymentsService,
    private readonly expenses: ExpensesService,
    private readonly catalog: SyncCatalogHandlers,
    private readonly admin: SyncAdminHandlers,
    private readonly quickAdd: SyncQuickAddHandlers,
  ) {}

  /** Les identifiants à regarder pour savoir si l'opération a laissé une anomalie. */
  entityIdsOf(op: PushOperationDto): string[] {
    const own = op.payload['id'];
    return typeof own === 'string'
      ? [op.entityId, own, op.opId]
      : [op.entityId, op.opId];
  }

  async apply(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    switch (op.type) {
      case 'sale.create':
      case 'sale.cancel':
        return this.applySale(user, op, now);
      case 'customer.create':
      case 'customer.payment':
        return this.applyCustomer(user, op, now);
      case 'stock.correction':
      case 'stock.exit':
        return this.applyStock(user, op, now);
      case 'purchase.create':
      case 'purchase.receive':
      case 'purchase.payment':
      case 'supplier.payment':
        return this.applyPurchasing(user, op, now);
      case 'expense.create':
        await this.expenses.create(
          user,
          await parse(CreateExpenseDto, { ...op.payload, id: op.entityId }),
          now,
        );
        return;
      default:
        if (isQuickAddOperation(op.type)) {
          return this.quickAdd.apply(
            user,
            op as PushOperationDto & { type: QuickAddOperationType },
            now,
          );
        }
        if (isAdminOperation(op.type)) {
          return this.admin.apply(
            user,
            op as PushOperationDto & { type: AdminOperationType },
            now,
          );
        }
        return this.catalog.apply(
          user,
          op as PushOperationDto & { type: CatalogOperationType },
          now,
        );
    }
  }

  private async applySale(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    const { payload } = op;
    if (op.type === 'sale.create') {
      const dto = await parse(OfflineSaleDto, {
        ...payload,
        id: op.entityId,
        occurredAt: payload['occurredAt'] ?? op.occurredAt,
      });
      await this.sales.create(user, dto, now, { offline: true });
      return;
    }
    const dto = await parse(CancelSaleDto, payload);
    try {
      await this.salesAdmin.cancel(user, op.entityId, dto, now);
    } catch (error) {
      // Déjà annulée (par un autre appareil ou un envoi précédent) : le résultat voulu est atteint.
      if (!(
        isAppException(error) && error.code === ErrorCode.SALE_ALREADY_CANCELLED
      )) {
        throw error;
      }
    }
  }

  private async applyCustomer(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    const { payload } = op;
    if (op.type === 'customer.payment') {
      const dto = await parse(CreateCustomerPaymentDto, {
        ...payload,
        id: payload['id'] ?? op.opId,
        occurredAt: payload['occurredAt'] ?? op.occurredAt,
      });
      // SYN-12 : un remboursement fait hors ligne est toujours accepté.
      await this.customers.pay(user, op.entityId, dto, now, {
        allowExceed: true,
      });
      return;
    }
    const dto = await parse(CreateCustomerDto, { ...payload, id: op.entityId });
    const created = await this.customers.create(user, dto);
    if (created.doublon !== null) {
      await this.repository.addAnomaly(user.boutiqueId, {
        type: 'TELEPHONE_EN_DOUBLE',
        entityType: 'customer',
        entityId: created.id,
        message: `Le téléphone de ${created.nom} est déjà celui de ${created.doublon.nom}.`,
      });
    }
  }

  private async applyStock(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    if (op.type === 'stock.correction') {
      await this.stock.correct(
        user,
        await parse(CreateCorrectionDto, op.payload),
        doneAt(op, now),
      );
      return;
    }
    await this.stock.exit(
      user,
      await parse(CreateExitDto, op.payload),
      doneAt(op, now),
    );
  }

  private async applyPurchasing(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    if (op.type === 'purchase.create') {
      await this.purchases.create(
        user,
        await parse(CreatePurchaseDto, op.payload),
        doneAt(op, now),
      );
      return;
    }
    if (op.type === 'purchase.receive') {
      await this.receptions.receive(
        user,
        op.entityId,
        await parse(CreateReceptionDto, op.payload),
        doneAt(op, now),
      );
      return;
    }
    const dto = await parse(CreatePaymentDto, op.payload);
    if (op.type === 'purchase.payment') {
      await this.payments.payPurchase(user, op.entityId, dto, doneAt(op, now));
      return;
    }
    await this.payments.paySupplier(user, op.entityId, dto, doneAt(op, now));
  }
}
