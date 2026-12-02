import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { PurchaseDetailDto } from './dto/purchase.dto';
import type { CreateReceptionDto } from './dto/reception.dto';
import { PurchasesService } from './purchases.service';
import {
  RECEPTIONS_REPOSITORY,
  type IReceptionsRepository,
  type ReceiveOutcome,
} from './repositories/receptions-repository.interface';

const today = (now: Date): string => now.toISOString().slice(0, 10);

/**
 * Réceptions (ACH-03, ACH-06) : le stock n'augmente qu'ici, de ce qui est reçu
 * (RG-14). Les frais entrent dans le coût de revient, pas dans les dépenses (RG-22).
 */
@Injectable()
export class ReceptionsService {
  constructor(
    @Inject(RECEPTIONS_REPOSITORY)
    private readonly repository: IReceptionsRepository,
    private readonly purchases: PurchasesService,
  ) {}

  async receive(
    current: AuthenticatedUser,
    purchaseId: string,
    dto: CreateReceptionDto,
    now: Date = new Date(),
  ): Promise<PurchaseDetailDto> {
    const ids = dto.lignes.map((line) => line.purchaseItemId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'Une ligne ne peut figurer qu’une fois par réception.',
      );
    }
    const outcome = await this.repository.receive(
      current.boutiqueId,
      purchaseId,
      {
        date: dto.date ?? today(now),
        frais: dto.frais ?? 0,
        lignes: dto.lignes.map((line) => ({
          purchaseItemId: line.purchaseItemId,
          quantite: line.quantite,
          datePeremption: line.datePeremption ?? null,
        })),
        userId: current.userId,
        deviceId: current.deviceId,
        now,
      },
    );
    this.assertReceived(outcome);
    return this.purchases.get(current, purchaseId);
  }

  private assertReceived(outcome: ReceiveOutcome): void {
    switch (outcome.kind) {
      case 'received':
        return;
      case 'notFound':
        throw new NotFoundException('Achat introuvable.');
      case 'unknownLine':
        throw new BadRequestException(
          'Cette ligne ne fait pas partie de cet achat.',
        );
      case 'decimal':
        throw new AppException({
          code: ErrorCode.DECIMAL_NOT_ALLOWED,
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          message: `L'unité « ${outcome.unit} » se compte en entiers.`,
          details: { unit: outcome.unit },
        });
      case 'exceeds':
        throw new AppException({
          code: ErrorCode.RECEPTION_EXCEEDS_ORDERED,
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          message: `Il ne reste que ${String(outcome.restant)} à recevoir pour « ${outcome.nom} ».`,
          details: {
            restant: outcome.restant,
            purchaseItemId: outcome.purchaseItemId,
          },
        });
    }
  }
}
