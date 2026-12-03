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
} from './repositories/sales-admin-repository.interface';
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
    );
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
      })),
      total,
      page: query.page,
      limit: query.limit,
    });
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
    return {
      ...(hasPermission(current.role, 'sales.read-all')
        ? {}
        : { userId: current.userId }),
      ...(query.from !== undefined ? { from: new Date(query.from) } : {}),
      ...(query.to !== undefined ? { to: new Date(query.to) } : {}),
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.productId !== undefined ? { productId: query.productId } : {}),
      ...(query.statut !== undefined ? { statut: query.statut } : {}),
    };
  }
}
