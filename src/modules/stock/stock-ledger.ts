import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma, StockMovementType, StockReason } from '@prisma/client';
import { randomUUID } from 'node:crypto';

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

const MILLI = 1000;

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
    const product = await tx.product.findFirst({
      where: { id: input.productId, boutiqueId: input.boutiqueId },
      select: { coutRevient: true },
    });
    if (product === null) {
      throw new NotFoundException('Produit introuvable.');
    }

    const avant = await this.lockStock(tx, input.boutiqueId, input.productId);
    const apres = avant + toMilli(input.quantite);
    const coutUnitaire = input.coutUnitaire ?? product.coutRevient;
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
