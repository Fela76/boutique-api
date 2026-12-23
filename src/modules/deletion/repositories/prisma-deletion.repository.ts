/* eslint-disable boutique/require-boutique-id-filter -- chaque `where` est { id, boutiqueId } ou { boutiqueId, … } ; les tables filles (prix, stock, conditionnements, lignes) sont atteintes par un produit déjà retrouvé dans cette boutique */
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import { findBlockers } from './deletion-blockers';
import type {
  Blocker,
  DeletableKind,
  FoundRecord,
  IDeletionRepository,
  RemoveInput,
} from './deletion-repository.interface';

/** Les fiches qui existent aussi sur les appareils : on y laisse une pierre tombale. */
const TOMBSTONE: Partial<Record<DeletableKind, string>> = {
  product: 'product',
  category: 'category',
  customer: 'customer',
};

@Injectable()
export class PrismaDeletionRepository implements IDeletionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    boutiqueId: string,
    kind: DeletableKind,
    id: string,
  ): Promise<FoundRecord | null> {
    const where = { id, boutiqueId };
    const named = (row: { nom: string } | null): FoundRecord | null =>
      row === null ? null : { label: row.nom };
    switch (kind) {
      case 'category':
        return named(await this.prisma.category.findFirst({ where }));
      case 'customer':
        return named(await this.prisma.customer.findFirst({ where }));
      case 'supplier':
        return named(await this.prisma.supplier.findFirst({ where }));
      case 'product':
        return named(await this.prisma.product.findFirst({ where }));
      case 'expenseCategory':
        return named(await this.prisma.expenseCategory.findFirst({ where }));
      case 'purchase': {
        const row = await this.prisma.purchase.findFirst({ where });
        return row === null ? null : { label: row.numero };
      }
      case 'expense': {
        const row = await this.prisma.expense.findFirst({ where });
        return row === null
          ? null
          : { label: `Dépense de ${String(row.montant)} GNF` };
      }
      case 'device': {
        const row = await this.prisma.device.findFirst({ where });
        return row === null ? null : { label: `${row.code} · ${row.nom}` };
      }
      case 'user': {
        const row = await this.prisma.user.findFirst({ where });
        return row === null
          ? null
          : { label: row.nom, role: row.role, actif: row.actif };
      }
    }
  }

  blockers(
    boutiqueId: string,
    kind: DeletableKind,
    id: string,
  ): Promise<Blocker[]> {
    return findBlockers(this.prisma, boutiqueId, kind, id);
  }

  async otherActiveAdmins(
    boutiqueId: string,
    exceptId: string,
  ): Promise<number> {
    return this.prisma.user.count({
      where: { boutiqueId, role: 'ADMIN', actif: true, id: { not: exceptId } },
    });
  }

  remove(
    boutiqueId: string,
    kind: DeletableKind,
    id: string,
    input: RemoveInput,
  ): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const where = { id, boutiqueId };
      switch (kind) {
        case 'category':
          await tx.category.deleteMany({ where });
          break;
        case 'customer':
          await tx.customer.deleteMany({ where });
          break;
        case 'supplier':
          // Le fournisseur principal d'un produit n'est qu'un raccourci : on le retire.
          await tx.product.updateMany({
            where: { boutiqueId, supplierId: id },
            data: { supplierId: null },
          });
          await tx.supplier.deleteMany({ where });
          break;
        case 'product':
          await tx.productPackaging.deleteMany({ where: { productId: id } });
          await tx.productPriceHistory.deleteMany({ where: { productId: id } });
          await tx.productStock.deleteMany({ where: { productId: id } });
          await tx.product.deleteMany({ where });
          break;
        case 'expenseCategory':
          await tx.expenseCategory.deleteMany({ where });
          break;
        case 'purchase':
          await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
          await tx.purchase.deleteMany({ where });
          break;
        case 'expense':
          await tx.expense.deleteMany({ where });
          break;
        case 'device':
          // Ses connexions ouvertes sont coupées ; sans historique, rien d'autre ne le cite.
          await tx.userSession.deleteMany({ where: { deviceId: id } });
          await tx.device.deleteMany({ where });
          break;
        case 'user':
          await tx.userSession.deleteMany({ where: { userId: id } });
          await tx.user.deleteMany({ where });
          break;
      }
      const entity = TOMBSTONE[kind];
      if (entity !== undefined) {
        await tx.deletedRecord.create({
          data: { boutiqueId, entity, entityId: id },
        });
      }
      await recordAudit(tx, {
        boutiqueId,
        userId: input.userId,
        deviceId: input.deviceId,
        action: `${kind}.delete`,
        entityType: kind,
        entityId: id,
        avant: { nom: input.label },
      });
    });
  }
}
