import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  ListMovementsQueryDto,
  MovementDto,
  ReverseMovementDto,
} from './dto/movement.dto';
import {
  MOVEMENTS_REPOSITORY,
  type IMovementsRepository,
  type MovementRow,
} from './repositories/movements-repository.interface';
import { isReversible } from './stock-rules';

export function toMovementDto(row: MovementRow): MovementDto {
  const coutUnitaire = Number(row.coutUnitaire);
  return {
    id: row.id,
    type: row.type,
    quantite: row.quantite,
    stockAvant: row.stockAvant,
    stockApres: row.stockApres,
    coutUnitaire,
    valeur: Math.round(row.quantite * coutUnitaire),
    motif: row.motif,
    precision: row.precision,
    refType: row.refType,
    refId: row.refId,
    annuleMouvementId: row.annuleMouvementId,
    annuleParId: row.annuleParId,
    annulable: isReversible(row.type) && row.annuleParId === null,
    fournisseurId: row.supplierId,
    produit: {
      id: row.product.id,
      nom: row.product.nom,
      unite: row.product.unit.nom,
      decimale: row.product.unit.decimale,
    },
    utilisateur: row.user,
    appareil: row.device,
    occurredAt: row.occurredAt.toISOString(),
  };
}

/** Mouvements de stock : STK-03, STK-07, STK-08 ; RG-25. Jamais modifiés ni supprimés. */
@Injectable()
export class StockMovementsService {
  constructor(
    @Inject(MOVEMENTS_REPOSITORY)
    private readonly repository: IMovementsRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListMovementsQueryDto,
  ): Promise<PaginatedResult<MovementDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.productId !== undefined ? { productId: query.productId } : {}),
      ...(query.type !== undefined ? { type: query.type } : {}),
      ...(query.userId !== undefined ? { userId: query.userId } : {}),
      ...(query.from !== undefined ? { from: new Date(query.from) } : {}),
      ...(query.to !== undefined ? { to: new Date(query.to) } : {}),
      ...(query.search !== undefined ? { search: query.search } : {}),
      sortOrder: query.sortOrder,
      skip: query.skip,
      take: query.limit,
    });
    return new PaginatedResult({
      items: items.map(toMovementDto),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async get(current: AuthenticatedUser, id: string): Promise<MovementDto> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Mouvement introuvable.');
    }
    return toMovementDto(row);
  }

  async reverse(
    current: AuthenticatedUser,
    id: string,
    dto: ReverseMovementDto,
    now: Date = new Date(),
  ): Promise<MovementDto> {
    const outcome = await this.repository.reverse(current.boutiqueId, id, {
      userId: current.userId,
      deviceId: current.deviceId,
      motif: dto.motif.trim(),
      now,
    });
    switch (outcome.kind) {
      case 'reversed':
        return toMovementDto(outcome.movement);
      case 'notFound':
        throw new NotFoundException('Mouvement introuvable.');
      case 'notReversible':
        throw new AppException({
          code: ErrorCode.MOVEMENT_NOT_REVERSIBLE,
          status: 422,
          message:
            outcome.type === 'VENTE' || outcome.type === 'ANNULATION_VENTE'
              ? 'Un mouvement de vente s’annule en annulant la vente.'
              : 'Ce mouvement ne peut pas être annulé.',
        });
      case 'alreadyReversed':
        throw new AppException({
          code: ErrorCode.MOVEMENT_ALREADY_REVERSED,
          status: 409,
          message: 'Ce mouvement a déjà été annulé.',
          details: { reversedById: outcome.reversedById },
        });
    }
  }
}
