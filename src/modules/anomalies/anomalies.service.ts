import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import { SalesAdminService } from '../sales/sales-admin.service';
import { StockOperationsService } from '../stock/stock-operations.service';
import type {
  AnomaliesSummaryDto,
  AnomalyDto,
  AnomalyTypeValue,
  ListAnomaliesQueryDto,
  ResolveAnomalyDto,
} from './dto/anomaly.dto';
import {
  ANOMALIES_REPOSITORY,
  type AnomalyRow,
  type IAnomaliesRepository,
} from './repositories/anomalies-repository.interface';

const DEFAULT_CANCEL_REASON = 'Vente à vérifier annulée';

/**
 * Les ventes « à vérifier » (OFF-03, SYN-07) : l'admin voit la raison, puis marque la vente
 * comme vérifiée, corrige le stock d'un produit ou annule la vente. Rien ne se supprime.
 */
@Injectable()
export class AnomaliesService {
  constructor(
    @Inject(ANOMALIES_REPOSITORY)
    private readonly repository: IAnomaliesRepository,
    private readonly stock: StockOperationsService,
    private readonly sales: SalesAdminService,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListAnomaliesQueryDto,
  ): Promise<PaginatedResult<AnomalyDto>> {
    const { items, total } = await this.repository.list(
      current.boutiqueId,
      {
        ...(query.resolu !== undefined ? { resolu: query.resolu } : {}),
        ...(query.type !== undefined ? { type: query.type } : {}),
      },
      { skip: query.skip, take: query.limit },
    );
    return new PaginatedResult({
      items: await this.toDtos(current.boutiqueId, items),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async summary(current: AuthenticatedUser): Promise<AnomaliesSummaryDto> {
    return { aVerifier: await this.repository.countOpen(current.boutiqueId) };
  }

  async get(current: AuthenticatedUser, id: string): Promise<AnomalyDto> {
    const row = await this.require(current, id);
    const [dto] = await this.toDtos(current.boutiqueId, [row]);
    if (dto === undefined) {
      throw new NotFoundException('Anomalie introuvable.');
    }
    return dto;
  }

  async resolve(
    current: AuthenticatedUser,
    id: string,
    dto: ResolveAnomalyDto,
    now: Date = new Date(),
  ): Promise<AnomalyDto> {
    const row = await this.require(current, id);
    if (row.resolu) {
      throw new AppException({
        code: ErrorCode.ANOMALY_ALREADY_RESOLVED,
        status: HttpStatus.CONFLICT,
        message: 'Cette anomalie est déjà traitée.',
      });
    }
    if (dto.action === 'CORRIGER_STOCK') {
      await this.correctStock(current, row, dto, now);
    } else if (dto.action === 'ANNULER_VENTE') {
      if (row.entityType !== 'sale') {
        throw new BadRequestException(
          'Cette anomalie ne concerne pas une vente.',
        );
      }
      await this.sales.cancel(
        current,
        row.entityId,
        { motif: dto.note?.trim() || DEFAULT_CANCEL_REASON },
        now,
      );
    }
    await this.repository.resolve(id, current.boutiqueId, current.userId, now);
    return this.get(current, id);
  }

  private async correctStock(
    current: AuthenticatedUser,
    row: AnomalyRow,
    dto: ResolveAnomalyDto,
    now: Date,
  ): Promise<void> {
    if (dto.productId === undefined || dto.quantiteComptee === undefined) {
      throw new BadRequestException(
        'Indiquez le produit et la quantité comptée.',
      );
    }
    const products = (
      await this.repository.productsOf(current.boutiqueId, [row.entityId])
    ).get(row.entityId);
    if (products?.some((p) => p.productId === dto.productId) !== true) {
      throw new BadRequestException('Ce produit n’est pas dans cette vente.');
    }
    await this.stock.correct(
      current,
      {
        productId: dto.productId,
        quantiteComptee: dto.quantiteComptee,
        motif: 'COMPTAGE',
      },
      now,
    );
  }

  private async require(
    current: AuthenticatedUser,
    id: string,
  ): Promise<AnomalyRow> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Anomalie introuvable.');
    }
    return row;
  }

  private async toDtos(
    boutiqueId: string,
    rows: AnomalyRow[],
  ): Promise<AnomalyDto[]> {
    const saleIds = rows
      .filter((r) => r.entityType === 'sale')
      .map((r) => r.entityId);
    const [sales, products] = await Promise.all([
      this.repository.salesOf(boutiqueId, saleIds),
      this.repository.productsOf(boutiqueId, saleIds),
    ]);
    const saleOf = new Map(sales.map((s) => [s.id, s]));
    return rows.map((row) => {
      const sale = saleOf.get(row.entityId);
      return {
        id: row.id,
        type: row.type as AnomalyTypeValue,
        message: row.message,
        entityType: row.entityType,
        entityId: row.entityId,
        resolu: row.resolu,
        resoluLe: row.resoluLe?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        vente:
          row.entityType !== 'sale' || sale === undefined
            ? null
            : {
                id: sale.id,
                numero: sale.numero,
                statut: sale.statut,
                total: Number(sale.total),
                vendeur: sale.vendeur,
                client: sale.client,
                occurredAt: sale.occurredAt.toISOString(),
              },
        produits: products.get(row.entityId) ?? [],
      };
    });
  }
}
