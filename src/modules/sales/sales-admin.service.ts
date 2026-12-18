import {
  HttpStatus,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hasPermission } from '../../common/access/permission-catalog';
import { ErrorCode } from '../../common/errors/error-code';
import { AppException } from '../../common/errors/app-exception';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CancelSaleDto,
  ListSalesQueryDto,
  SaleListItemDto,
  SalesSummaryDto,
} from './dto/sale-admin.dto';
import type { SaleDto } from './dto/sale.dto';
import {
  SALES_ADMIN_REPOSITORY,
  type ISalesAdminRepository,
  type SaleListFilters,
  type SaleListRow,
} from './repositories/sales-admin-repository.interface';
import { salesFilters } from './sales-filters';
import type { SaleRepayments } from './repayment-allocation';
import { SalesService } from './sales.service';

/**
 * Lister, résumer et annuler les ventes (VTE-10, VTE-11, HIS-01). Le vendeur ne voit
 * que ses ventes ; l'admin voit tout et seul il annule (RG-11).
 */
@Injectable()
export class SalesAdminService {
  constructor(
    @Inject(SALES_ADMIN_REPOSITORY)
    private readonly repository: ISalesAdminRepository,
    private readonly sales: SalesService,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListSalesQueryDto,
  ): Promise<PaginatedResult<SaleListItemDto>> {
    const { items, total } = await this.repository.list(
      current.boutiqueId,
      this.filters(current, query),
      { skip: query.skip, take: query.limit },
      { by: query.sortBy, order: query.sortOrder },
    );
    const allocations = await this.allocations(current.boutiqueId, items);
    return new PaginatedResult({
      items: items.map((row) => ({
        id: row.id,
        numero: row.numero,
        statut: row.statut,
        occurredAt: row.occurredAt.toISOString(),
        vendeur: row.vendeur,
        client: row.client,
        articles: row.articles,
        total: Number(row.total),
        montantRegle: Number(row.montantRegle),
        resteDu: Number(row.resteDu),
        rembourse: Number(allocations.get(row.id)?.rembourse ?? 0n),
        resteActuel:
          row.statut === 'ANNULEE'
            ? 0
            : Math.max(
                Number(row.resteDu) -
                  Number(allocations.get(row.id)?.rembourse ?? 0n),
                0,
              ),
      })),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  /** Remboursements répartis sur les ventes à crédit des clients de cette page. */
  private async allocations(
    boutiqueId: string,
    rows: readonly SaleListRow[],
  ): Promise<Map<string, SaleRepayments>> {
    const customers = new Set(
      rows
        .filter((row) => row.clientId !== null && row.resteDu > 0n)
        .map((row) => row.clientId),
    );
    const merged = new Map<string, SaleRepayments>();
    for (const customerId of customers) {
      if (customerId === null) continue;
      for (const [id, value] of await this.sales.repaymentsOf(
        boutiqueId,
        customerId,
      )) {
        merged.set(id, value);
      }
    }
    return merged;
  }

  async summary(
    current: AuthenticatedUser,
    query: ListSalesQueryDto,
  ): Promise<SalesSummaryDto> {
    const totals = await this.repository.summary(
      current.boutiqueId,
      this.filters(current, query),
    );
    return {
      nombre: totals.nombre,
      total: Number(totals.total),
      encaisse: Number(totals.encaisse),
      credit: Number(totals.credit),
      remises: Number(totals.remises),
    };
  }

  async cancel(
    current: AuthenticatedUser,
    saleId: string,
    dto: CancelSaleDto,
    now: Date = new Date(),
  ): Promise<SaleDto> {
    if (!hasPermission(current.role, 'sales.cancel')) {
      throw new ForbiddenException('Seul l’admin annule une vente.');
    }
    const outcome = await this.repository.cancel(current.boutiqueId, saleId, {
      motif: dto.motif.trim(),
      userId: current.userId,
      deviceId: current.deviceId,
      now,
    });
    if (outcome === 'notFound') {
      throw new NotFoundException('Vente introuvable.');
    }
    if (outcome === 'alreadyCancelled') {
      throw new AppException({
        code: ErrorCode.SALE_ALREADY_CANCELLED,
        status: HttpStatus.CONFLICT,
        message: 'Cette vente est déjà annulée.',
      });
    }
    return this.sales.get(current, saleId);
  }

  private filters(
    current: AuthenticatedUser,
    query: ListSalesQueryDto,
  ): SaleListFilters {
    return salesFilters(current, query);
  }
}
