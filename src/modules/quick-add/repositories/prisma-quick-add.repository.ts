import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { normalizeName } from '../../../common/text/normalize-name';
import { recordAudit } from '../../audit-logs/audit-log';
import { StockLedger } from '../../stock/stock-ledger';
import {
  type ArrivalInput,
  type IQuickAddRepository,
  type QuickProduct,
  type StartingStockInput,
  type ToCompleteRow,
} from './quick-add-repository.interface';

const num = (value: Prisma.Decimal): number => Number(value.toString());

/** Le premier mot sert à ne ramener que les produits qui peuvent porter le même nom. */
function firstWord(nom: string): string {
  return nom.trim().split(/\s+/)[0] ?? '';
}

@Injectable()
export class PrismaQuickAddRepository implements IQuickAddRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  async defaultThreshold(boutiqueId: string): Promise<number> {
    const boutique = await this.prisma.boutique.findUnique({
      where: { id: boutiqueId },
      select: { seuilParDefaut: true },
    });
    return boutique === null ? 0 : num(boutique.seuilParDefaut);
  }

  async setDefaultThreshold(boutiqueId: string, value: number): Promise<void> {
    await this.prisma.boutique.update({
      where: { id: boutiqueId },
      data: { seuilParDefaut: value },
    });
  }

  async findActiveByName(
    boutiqueId: string,
    nom: string,
  ): Promise<{ id: string; nom: string } | null> {
    const wanted = normalizeName(nom);
    const candidates = await this.prisma.product.findMany({
      where: {
        boutiqueId,
        actif: true,
        nom: { startsWith: firstWord(nom), mode: 'insensitive' },
      },
      select: { id: true, nom: true },
      take: 200,
    });
    return candidates.find((c) => normalizeName(c.nom) === wanted) ?? null;
  }

  async findProduct(
    boutiqueId: string,
    id: string,
  ): Promise<QuickProduct | null> {
    const row = await this.prisma.product.findFirst({
      where: { id, boutiqueId },
      select: {
        id: true,
        nom: true,
        actif: true,
        coutConnu: true,
        aCompleter: true,
        unit: { select: { nom: true, decimale: true } },
        stock: { select: { quantite: true } },
      },
    });
    if (row === null) return null;
    return {
      id: row.id,
      nom: row.nom,
      actif: row.actif,
      unite: row.unit,
      stock: row.stock === null ? 0 : num(row.stock.quantite),
      coutConnu: row.coutConnu,
      aCompleter: row.aCompleter,
    };
  }

  findUnit(
    boutiqueId: string,
    id: string,
  ): Promise<{ nom: string; decimale: boolean; actif: boolean } | null> {
    return this.prisma.unit.findFirst({
      where: { id, boutiqueId },
      select: { nom: true, decimale: true, actif: true },
    });
  }

  async findPackaging(
    boutiqueId: string,
    productId: string,
    packagingId: string,
  ): Promise<{ id: string; quantiteBase: number } | null> {
    const row = await this.prisma.productPackaging.findFirst({
      where: { id: packagingId, productId, boutiqueId, actif: true },
      select: { id: true, quantiteBase: true },
    });
    return row === null
      ? null
      : { id: row.id, quantiteBase: num(row.quantiteBase) };
  }

  findMovement(
    boutiqueId: string,
    id: string,
  ): Promise<{ id: string; productId: string } | null> {
    return this.prisma.stockMovement.findFirst({
      where: { id, boutiqueId },
      select: { id: true, productId: true },
    });
  }

  async recordStartingStock(
    tx: Prisma.TransactionClient,
    input: StartingStockInput,
  ): Promise<string | null> {
    await tx.product.updateMany({
      where: { id: input.productId, boutiqueId: input.boutiqueId },
      data: { coutConnu: input.coutConnu, aCompleter: input.aCompleter },
    });
    let movementId: string | null = null;
    if (input.quantite > 0) {
      const movement = await this.ledger.record(tx, {
        boutiqueId: input.boutiqueId,
        productId: input.productId,
        type: 'ENTREE',
        motif: 'STOCK_DE_DEPART',
        quantite: input.quantite,
        userId: input.userId,
        occurredAt: input.now,
        ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
      });
      movementId = movement.id;
    }
    await recordAudit(tx, {
      boutiqueId: input.boutiqueId,
      userId: input.userId,
      deviceId: input.deviceId,
      action: 'product.quick-create',
      entityType: 'product',
      entityId: input.productId,
      apres: {
        quantite: input.quantite,
        coutConnu: input.coutConnu,
        aCompleter: input.aCompleter,
      },
    });
    return movementId;
  }

  recordArrival(input: ArrivalInput): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const movement = await this.ledger.record(tx, {
        boutiqueId: input.boutiqueId,
        productId: input.productId,
        type: 'ENTREE',
        motif: 'ARRIVAGE',
        quantite: input.quantite,
        id: input.id ?? randomUUID(),
        userId: input.userId,
        occurredAt: input.now,
        ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
      });
      await tx.product.updateMany({
        where: { id: input.productId, boutiqueId: input.boutiqueId },
        data: { aCompleter: true },
      });
      return movement.id;
    });
  }

  async listToComplete(boutiqueId: string): Promise<ToCompleteRow[]> {
    const products = await this.prisma.product.findMany({
      where: { boutiqueId, actif: true, aCompleter: true },
      orderBy: { updatedAt: 'desc' },
      take: 500,
      select: {
        id: true,
        nom: true,
        imageUrl: true,
        seuilAlerte: true,
        coutConnu: true,
        unit: { select: { nom: true } },
        stock: { select: { quantite: true } },
      },
    });
    const ids = products.map((p) => p.id);
    const entries = await this.prisma.stockMovement.findMany({
      where: { boutiqueId, type: 'ENTREE', productId: { in: ids } },
      orderBy: { occurredAt: 'desc' },
      select: { productId: true, motif: true, userId: true, occurredAt: true },
    });
    const users = await this.prisma.user.findMany({
      where: {
        boutiqueId,
        id: { in: [...new Set(entries.map((e) => e.userId))] },
      },
      select: { id: true, nom: true, role: true },
    });
    const byUser = new Map(users.map((u) => [u.id, u]));
    const lastEntry = new Map<string, (typeof entries)[number]>();
    for (const entry of entries) {
      if (!lastEntry.has(entry.productId))
        lastEntry.set(entry.productId, entry);
    }
    return products.map((p) => {
      const entry = lastEntry.get(p.id);
      const author = entry === undefined ? undefined : byUser.get(entry.userId);
      return {
        id: p.id,
        nom: p.nom,
        imageUrl: p.imageUrl,
        unite: p.unit.nom,
        stock: p.stock === null ? 0 : num(p.stock.quantite),
        seuilAlerte: num(p.seuilAlerte),
        coutConnu: p.coutConnu,
        derniereEntree:
          entry === undefined
            ? null
            : {
                motif:
                  entry.motif === 'STOCK_DE_DEPART' ||
                  entry.motif === 'ARRIVAGE'
                    ? entry.motif
                    : null,
                userNom: author?.nom ?? '—',
                parVendeur: author?.role === 'VENDEUR',
                occurredAt: entry.occurredAt,
              },
      };
    });
  }

  markSeen(
    boutiqueId: string,
    userId: string,
    deviceId: string | null,
    id: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.product.updateMany({
        where: { id, boutiqueId },
        data: { aCompleter: false },
      });
      if (count === 0) return false;
      await recordAudit(tx, {
        boutiqueId,
        userId,
        deviceId,
        action: 'product.seen',
        entityType: 'product',
        entityId: id,
      });
      return true;
    });
  }
}
