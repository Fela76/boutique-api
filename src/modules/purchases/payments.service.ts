import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { SuppliersService } from '../suppliers/suppliers.service';
import type {
  CreatePaymentDto,
  SupplierPaymentResultDto,
} from './dto/payment.dto';
import type { PurchaseDetailDto } from './dto/purchase.dto';
import {
  PAYMENTS_REPOSITORY,
  type IPaymentsRepository,
  type PaymentInput,
} from './repositories/payments-repository.interface';
import { PurchasesService } from './purchases.service';

function exceeds(resteDu: bigint, what: string): AppException {
  return new AppException({
    code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message: `${what} : il reste ${String(resteDu)} GNF à payer.`,
    details: { resteDu: Number(resteDu) },
  });
}

/**
 * Paiements aux fournisseurs (ACH-04) : jamais plus que le reste dû. Un paiement
 * réduit le reste dû de l'achat et la dette du fournisseur, et ne se supprime pas.
 */
@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PAYMENTS_REPOSITORY)
    private readonly repository: IPaymentsRepository,
    private readonly purchases: PurchasesService,
    private readonly suppliers: SuppliersService,
  ) {}

  async payPurchase(
    current: AuthenticatedUser,
    purchaseId: string,
    dto: CreatePaymentDto,
    now: Date = new Date(),
  ): Promise<PurchaseDetailDto> {
    const outcome = await this.repository.payPurchase(
      current.boutiqueId,
      purchaseId,
      this.input(current, dto, now),
    );
    if (outcome.kind === 'notFound') {
      throw new NotFoundException('Achat introuvable.');
    }
    if (outcome.kind === 'exceeds') {
      throw exceeds(
        outcome.resteDu,
        'Ce paiement dépasse le reste dû de l’achat',
      );
    }
    return this.purchases.get(current, purchaseId);
  }

  async paySupplier(
    current: AuthenticatedUser,
    supplierId: string,
    dto: CreatePaymentDto,
    now: Date = new Date(),
  ): Promise<SupplierPaymentResultDto> {
    const outcome = await this.repository.paySupplier(
      current.boutiqueId,
      supplierId,
      this.input(current, dto, now),
    );
    if (outcome.kind === 'notFound') {
      throw new NotFoundException('Fournisseur introuvable.');
    }
    if (outcome.kind === 'exceeds') {
      throw exceeds(
        outcome.resteDu,
        'Ce paiement dépasse ce que vous devez au fournisseur',
      );
    }
    return {
      fournisseur: await this.suppliers.get(current, supplierId),
      repartition: outcome.repartition.map((share) => ({
        purchaseId: share.purchaseId,
        numero: share.numero,
        montant: Number(share.montant),
      })),
    };
  }

  private input(
    current: AuthenticatedUser,
    dto: CreatePaymentDto,
    now: Date,
  ): PaymentInput {
    return {
      montant: BigInt(dto.montant),
      moyen: dto.moyen,
      userId: current.userId,
      deviceId: current.deviceId,
      now,
    };
  }
}
