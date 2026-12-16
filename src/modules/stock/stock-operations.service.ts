import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { StockMovementType, StockReason } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { MovementDto } from './dto/movement.dto';
import type {
  CorrectionResultDto,
  CreateCorrectionDto,
  CreateExitDto,
} from './dto/operations.dto';
import {
  MOVEMENTS_REPOSITORY,
  type IMovementsRepository,
} from './repositories/movements-repository.interface';
import {
  OPERATIONS_REPOSITORY,
  type IOperationsRepository,
  type OperationProduct,
} from './repositories/operations-repository.interface';
import { toMovementDto } from './stock-movements.service';
import { assertReason, inventoryGap, StockRuleError } from './stock-rules';

/** Une règle du stock violée devient « motif invalide » : l'écran rend la précision obligatoire. */
function checkReason(
  type: StockMovementType,
  motif: StockReason,
  precision: string | null,
): void {
  try {
    assertReason(type, motif, precision);
  } catch (error) {
    if (error instanceof StockRuleError) {
      throw new AppException({
        code: ErrorCode.REASON_INVALID,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: error.message,
      });
    }
    throw error;
  }
}

/** Une unité qui ne se divise pas (pièce, carton) refuse 1,5. */
function checkQuantity(product: OperationProduct, quantity: number): void {
  if (!product.unit.decimale && !Number.isInteger(quantity)) {
    throw new AppException({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `L'unité « ${product.unit.nom} » se compte en entiers : ${quantity} n'est pas permis.`,
      details: { unit: product.unit.nom },
    });
  }
}

const clean = (text: string | undefined): string | null => {
  const value = text?.trim();
  return value === undefined || value === '' ? null : value;
};

/** Sorties hors vente (STK-05) et corrections de stock (STK-02) : chacune est un mouvement. */
@Injectable()
export class StockOperationsService {
  constructor(
    @Inject(OPERATIONS_REPOSITORY)
    private readonly operations: IOperationsRepository,
    @Inject(MOVEMENTS_REPOSITORY)
    private readonly movements: IMovementsRepository,
  ) {}

  async exit(
    current: AuthenticatedUser,
    dto: CreateExitDto,
    now: Date = new Date(),
  ): Promise<MovementDto> {
    if (dto.id !== undefined) {
      // Déjà enregistrée par un envoi précédent de la même sortie.
      const known = await this.movements.findById(dto.id, current.boutiqueId);
      if (known !== null) return toMovementDto(known);
    }
    const precision = clean(dto.precision);
    checkReason('SORTIE', dto.motif, precision);
    const product = await this.requireProduct(current, dto.productId);
    checkQuantity(product, dto.quantite);
    const supplierId = await this.checkSupplier(current, dto);

    const { movementId } = await this.operations.recordExit(
      current.boutiqueId,
      {
        ...(dto.id !== undefined ? { id: dto.id } : {}),
        productId: product.id,
        quantite: dto.quantite,
        motif: dto.motif,
        precision,
        supplierId,
        userId: current.userId,
        deviceId: current.deviceId,
        now,
      },
    );
    return this.load(current, movementId);
  }

  async correct(
    current: AuthenticatedUser,
    dto: CreateCorrectionDto,
    now: Date = new Date(),
  ): Promise<CorrectionResultDto> {
    const precision = clean(dto.precision);
    checkReason('CORRECTION', dto.motif, precision);
    const product = await this.requireProduct(current, dto.productId);
    checkQuantity(product, dto.quantiteComptee);

    const outcome = await this.operations.recordCount(current.boutiqueId, {
      productId: product.id,
      quantiteComptee: dto.quantiteComptee,
      motif: dto.motif,
      precision,
      userId: current.userId,
      deviceId: current.deviceId,
      now,
    });
    const gap = inventoryGap(
      outcome.stockAvant,
      dto.quantiteComptee,
      Number(outcome.coutUnitaire),
    );
    return {
      ecart: gap.ecart,
      valeurEcart: gap.valeurEcart,
      mouvement:
        outcome.movementId === null
          ? null
          : await this.load(current, outcome.movementId),
    };
  }

  private async requireProduct(
    current: AuthenticatedUser,
    productId: string,
  ): Promise<OperationProduct> {
    const product = await this.operations.findProduct(
      current.boutiqueId,
      productId,
    );
    if (product === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return product;
  }

  /** Le fournisseur ne se précise que pour un retour, et doit être celui de la boutique. */
  private async checkSupplier(
    current: AuthenticatedUser,
    dto: CreateExitDto,
  ): Promise<string | null> {
    if (dto.supplierId === undefined) {
      return null;
    }
    if (dto.motif !== 'RETOUR_FOURNISSEUR') {
      throw new AppException({
        code: ErrorCode.REASON_INVALID,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: 'Le fournisseur ne se précise que pour un retour.',
      });
    }
    if (
      !(await this.operations.supplierExists(
        current.boutiqueId,
        dto.supplierId,
      ))
    ) {
      throw new NotFoundException('Fournisseur introuvable.');
    }
    return dto.supplierId;
  }

  private async load(
    current: AuthenticatedUser,
    movementId: string,
  ): Promise<MovementDto> {
    const row = await this.movements.findById(movementId, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Mouvement introuvable.');
    }
    return toMovementDto(row);
  }
}
