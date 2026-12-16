import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { StockLedger } from '../stock-ledger';
import type {
  CountInput,
  CountOutcome,
  ExitInput,
  IOperationsRepository,
  OperationProduct,
} from './operations-repository.interface';

@Injectable()
export class PrismaOperationsRepository implements IOperationsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  async findProduct(
    boutiqueId: string,
    productId: string,
  ): Promise<OperationProduct | null> {
    return this.prisma.product.findFirst({
      where: { id: productId, boutiqueId },
      select: { id: true, unit: { select: { nom: true, decimale: true } } },
    });
  }

  async supplierExists(
    boutiqueId: string,
    supplierId: string,
  ): Promise<boolean> {
    const count = await this.prisma.supplier.count({
      where: { id: supplierId, boutiqueId },
    });
    return count > 0;
  }

  recordExit(
    boutiqueId: string,
    input: ExitInput,
  ): Promise<{ movementId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const movement = await this.ledger.record(tx, {
        boutiqueId,
        productId: input.productId,
        type: 'SORTIE',
        ...(input.id !== undefined ? { id: input.id } : {}),
        quantite: -input.quantite,
        motif: input.motif,
        userId: input.userId,
        occurredAt: input.now,
        ...(input.precision !== null ? { precision: input.precision } : {}),
        ...(input.supplierId !== null ? { supplierId: input.supplierId } : {}),
        ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
      });
      return { movementId: movement.id };
    });
  }

  recordCount(boutiqueId: string, input: CountInput): Promise<CountOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const result = await this.ledger.recordCount(tx, {
        boutiqueId,
        productId: input.productId,
        quantiteComptee: input.quantiteComptee,
        motif: input.motif,
        userId: input.userId,
        occurredAt: input.now,
        ...(input.precision !== null ? { precision: input.precision } : {}),
        ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
      });
      return {
        movementId: result.movement?.id ?? null,
        stockAvant: result.stockAvant,
        coutUnitaire: result.coutUnitaire,
      };
    });
  }
}
