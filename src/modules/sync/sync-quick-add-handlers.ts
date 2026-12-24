import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import {
  QuickAddStockDto,
  QuickCreateProductDto,
} from '../quick-add/dto/quick-add.dto';
import { QuickAddService } from '../quick-add/quick-add.service';
import type { PushOperationDto } from './dto/sync.dto';
import { doneAt, parse } from './sync-parse';

export type QuickAddOperationType = 'product.quick-create' | 'stock.quick-add';

export function isQuickAddOperation(
  type: string,
): type is QuickAddOperationType {
  return type === 'product.quick-create' || type === 'stock.quick-add';
}

/**
 * Ajout rapide fait sans réseau (ADR 0011). Même service que la route HTTP : les droits (aucun
 * prix pour un vendeur) et le stock passent par les mêmes règles. Un envoi répété ne compte
 * qu'une fois : le produit porte l'identifiant de l'appareil, le mouvement celui de l'opération.
 */
@Injectable()
export class SyncQuickAddHandlers {
  constructor(private readonly quickAdd: QuickAddService) {}

  async apply(
    user: AuthenticatedUser,
    op: PushOperationDto & { type: QuickAddOperationType },
    now: Date,
  ): Promise<void> {
    const at = doneAt(op, now);
    if (op.type === 'product.quick-create') {
      const dto = await parse(QuickCreateProductDto, {
        ...op.payload,
        id: op.entityId,
        // Hors ligne, deux appareils ont pu créer le même nom : on garde les deux, le patron tranche.
        ignorerDoublon: true,
      });
      await this.quickAdd.createProduct(user, dto, at);
      return;
    }
    const dto = await parse(QuickAddStockDto, { ...op.payload, id: op.opId });
    await this.quickAdd.addStock(user, dto, at);
  }
}
