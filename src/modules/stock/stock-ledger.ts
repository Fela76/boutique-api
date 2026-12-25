import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma, StockMovementType, StockReason } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { recordAudit } from '../audit-logs/audit-log';

/** Transaction ouverte par l'appelant : le mouvement et son opération réussissent ou échouent ensemble. */
export type StockTx = Prisma.TransactionClient;

export interface MovementInput {
  boutiqueId: string;
  productId: string;
  type: StockMovementType;
  /** Signée, en unité de base, 3 décimales au plus : négative pour une sortie. */
  quantite: number;
  userId: string;
  occurredAt: Date;
  /** Identifiant fourni par l'appareil (synchronisation) ; sinon généré. */
  id?: string;
  deviceId?: string;
  motif?: StockReason;
  precision?: string;
  refType?: string;
  refId?: string;
  /** Mouvement que celui-ci annule (type ANNULATION_MOUVEMENT). */
  annuleMouvementId?: string;
  supplierId?: string;
  /** Coût de revient unitaire ; absent : celui du produit à cet instant. */
  coutUnitaire?: bigint;
}

export interface MovementRecord {
  id: string;
  productId: string;
  type: StockMovementType;
  quantite: number;
  stockAvant: number;
  stockApres: number;
  coutUnitaire: bigint;
}

/** Ce que l'appelant donne pour une correction : la quantité comptée, pas l'écart. */
export type CountInput = Omit<MovementInput, 'quantite' | 'type'> & {
  quantiteComptee: number;
  /** Correction à la main (défaut) ou mouvement d'un inventaire validé. */
  type?: 'CORRECTION' | 'INVENTAIRE';
};

export interface CountRecord {
  /** Absent quand le comptage est égal au stock : rien à corriger. */
  movement: MovementRecord | null;
  stockAvant: number;
  coutUnitaire: bigint;
}

const MILLI = 1000;

/** Les mouvements qui laissent une trace dans le journal d'audit (D-04). */
const AUDITED_MOVEMENTS: readonly StockMovementType[] = [
  'SORTIE',
  'CORRECTION',
  'INVENTAIRE',
  'ANNULATION_MOUVEMENT',
  'ANNULATION_VENTE',
  'ENTREE',
];

/** Quantité → millièmes entiers, pour additionner sans erreur d'arrondi. */
export function toMilli(value: number): number {
  return Math.round(value * MILLI);
}

export function fromMilli(value: number): number {
  return value / MILLI;
}

/** Une quantité acceptée : non nulle, trois décimales au plus. */
export function assertQuantity(quantite: number): void {
  const milli = toMilli(quantite);
  if (
    !Number.isFinite(quantite) ||
    milli === 0 ||
    Math.abs(milli - quantite * MILLI) > 1e-6
  ) {
    throw new UnprocessableEntityException(
      'La quantité d’un mouvement doit être non nulle, avec trois décimales au plus.',
    );
  }
}

/** Une quantité comptée : zéro permis, jamais négative, trois décimales au plus. */
export function assertCounted(quantite: number): void {
  const milli = toMilli(quantite);
  if (
    !Number.isFinite(quantite) ||
    milli < 0 ||
    Math.abs(milli - quantite * MILLI) > 1e-6
  ) {
    throw new UnprocessableEntityException(
      'La quantité comptée ne peut pas être négative, avec trois décimales au plus.',
    );
  }
}

/**
 * Seul écrivain de `stock_movements` (RG-02, ADR 0004).
 *
 * Il tourne dans la transaction de l'appelant : il verrouille la ligne
 * `product_stock` du produit (`FOR UPDATE`), lit le stock, écrit le mouvement
 * avec `stock_avant` et `stock_apres`, puis met le cache à jour. Deux mouvements
 * simultanés sur un même produit passent donc l'un après l'autre : aucun n'est
 * perdu et la chaîne `stock_avant → stock_apres` reste continue.
 *
 * Le stock peut devenir négatif : une vente faite hors ligne ne se refuse pas
 * (état « négatif », STK-09).
 */
@Injectable()
export class StockLedger {
  async record(tx: StockTx, input: MovementInput): Promise<MovementRecord> {
    assertQuantity(input.quantite);
    const coutRevient = await this.findCost(tx, input);
    const avant = await this.lockStock(tx, input.boutiqueId, input.productId);
    const delta = toMilli(input.quantite);
    const movement = await this.write(tx, input, coutRevient, avant, delta);
    await this.alreadyCounted(tx, input, coutRevient, avant + delta);
    return movement;
  }

  /**
   * Un mouvement fait sans Internet peut arriver après la validation d'un inventaire compté
   * plus tard que lui : la quantité comptée le contient déjà. Un mouvement « Inventaire »
   * opposé l'annule dans le stock, et l'écart de la ligne est corrigé d'autant (5 savons
   * vendus avant le comptage ne sont pas une perte).
   */
  private async alreadyCounted(
    tx: StockTx,
    input: MovementInput,
    coutRevient: bigint,
    avant: number,
  ): Promise<void> {
    if (input.type === 'INVENTAIRE') return;
    const item = await tx.inventoryItem.findFirst({
      where: {
        productId: input.productId,
        compteLe: { gt: input.occurredAt },
        inventory: { boutiqueId: input.boutiqueId, statut: 'VALIDE' },
      },
      orderBy: { compteLe: 'asc' },
    });
    if (item === null || item.ecart === null) return;
    const delta = -toMilli(input.quantite);
    await this.write(
      tx,
      {
        boutiqueId: input.boutiqueId,
        productId: input.productId,
        type: 'INVENTAIRE',
        motif: 'COMPTAGE',
        quantite: fromMilli(delta),
        refType: 'inventory',
        refId: item.inventoryId,
        userId: input.userId,
        occurredAt: input.occurredAt,
        ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
      },
      coutRevient,
      avant,
      delta,
    );
    const ecart = toMilli(Number(item.ecart.toString())) + delta;
    const theorique =
      toMilli(Number(item.quantiteTheorique?.toString() ?? 0)) - delta;
    await tx.inventoryItem.update({
      where: { id: item.id },
      data: {
        ecart: fromMilli(ecart),
        quantiteTheorique: fromMilli(theorique),
        valeurEcart: BigInt(Math.round(fromMilli(ecart) * Number(coutRevient))),
      },
    });
  }

  /**
   * Correction de stock (STK-02) : l'appelant donne la quantité comptée, le
   * grand livre calcule l'écart sous verrou, avec le stock réel du moment.
   * Écart nul : aucun mouvement n'est écrit.
   */
  async recordCount(tx: StockTx, input: CountInput): Promise<CountRecord> {
    assertCounted(input.quantiteComptee);
    const coutRevient = await this.findCost(tx, input);
    const avant = await this.lockStock(tx, input.boutiqueId, input.productId);
    const coutUnitaire = input.coutUnitaire ?? coutRevient;
    const ecart = toMilli(input.quantiteComptee) - avant;
    if (ecart === 0) {
      return { movement: null, stockAvant: fromMilli(avant), coutUnitaire };
    }
    const movement = await this.write(
      tx,
      {
        ...input,
        type: input.type ?? 'CORRECTION',
        quantite: fromMilli(ecart),
      },
      coutRevient,
      avant,
      ecart,
    );
    return { movement, stockAvant: fromMilli(avant), coutUnitaire };
  }

  private async findCost(
    tx: StockTx,
    input: { boutiqueId: string; productId: string },
  ): Promise<bigint> {
    const product = await tx.product.findFirst({
      where: { id: input.productId, boutiqueId: input.boutiqueId },
      select: { coutRevient: true },
    });
    if (product === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return product.coutRevient;
  }

  /**
   * Les mouvements sensibles laissent une trace dans le journal d'audit, dans la même transaction :
   * sorties, corrections, inventaires et annulations. Les ventes et réceptions ont leur propre trace.
   */
  private async audit(
    tx: StockTx,
    input: MovementInput,
    movementId: string,
    avant: number,
    apres: number,
  ): Promise<void> {
    if (!AUDITED_MOVEMENTS.includes(input.type)) {
      return;
    }
    await recordAudit(tx, {
      boutiqueId: input.boutiqueId,
      userId: input.userId,
      deviceId: input.deviceId ?? null,
      action: `stock.${input.type.toLowerCase()}`,
      entityType: 'stock_movement',
      entityId: movementId,
      avant: { productId: input.productId, stock: avant },
      apres: {
        stock: apres,
        quantite: input.quantite,
        motif: input.motif ?? null,
        precision: input.precision ?? null,
      },
    });
  }

  private async write(
    tx: StockTx,
    input: MovementInput,
    coutRevient: bigint,
    avant: number,
    delta: number,
  ): Promise<MovementRecord> {
    const apres = avant + delta;
    const coutUnitaire = input.coutUnitaire ?? coutRevient;
    const id = input.id ?? randomUUID();

    await tx.stockMovement.create({
      data: {
        id,
        boutiqueId: input.boutiqueId,
        productId: input.productId,
        type: input.type,
        quantite: input.quantite,
        stockAvant: fromMilli(avant),
        stockApres: fromMilli(apres),
        coutUnitaire,
        motif: input.motif ?? null,
        precision: input.precision ?? null,
        refType: input.refType ?? null,
        refId: input.refId ?? null,
        annuleMouvementId: input.annuleMouvementId ?? null,
        supplierId: input.supplierId ?? null,
        userId: input.userId,
        deviceId: input.deviceId ?? null,
        occurredAt: input.occurredAt,
      },
    });
    await tx.productStock.update({
      where: { productId: input.productId },
      data: { quantite: fromMilli(apres) },
    });
    await this.audit(tx, input, id, fromMilli(avant), fromMilli(apres));

    return {
      id,
      productId: input.productId,
      type: input.type,
      quantite: input.quantite,
      stockAvant: fromMilli(avant),
      stockApres: fromMilli(apres),
      coutUnitaire,
    };
  }

  /** Crée la ligne de stock au premier mouvement, la verrouille, renvoie le stock en millièmes. */
  private async lockStock(
    tx: StockTx,
    boutiqueId: string,
    productId: string,
  ): Promise<number> {
    await tx.$executeRaw`
      INSERT INTO "product_stock" ("product_id", "boutique_id", "quantite", "updated_at")
      VALUES (${productId}::uuid, ${boutiqueId}::uuid, 0, now())
      ON CONFLICT ("product_id") DO NOTHING`;
    const rows = await tx.$queryRaw<{ quantite: string }[]>`
      SELECT "quantite"::text AS "quantite"
      FROM "product_stock"
      WHERE "product_id" = ${productId}::uuid AND "boutique_id" = ${boutiqueId}::uuid
      FOR UPDATE`;
    const row = rows[0];
    if (row === undefined) {
      throw new NotFoundException('Produit introuvable.');
    }
    return toMilli(Number(row.quantite));
  }
}
