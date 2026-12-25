import {
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { hasPermission } from '../../common/access/permission-catalog';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import { ProductsService } from '../products/products.service';
import { assertQuantityAllowed } from '../products/quantity-rule';
import { planLine } from '../purchases/purchase-plan';
import { PurchasesService } from '../purchases/purchases.service';
import {
  QuickAddResultDto,
  QuickAddSettingsDto,
  QuickAddStockDto,
  QuickCreateProductDto,
  ToCompleteItemDto,
  ToCompleteQueryDto,
  type ToCompleteReason,
} from './dto/quick-add.dto';
import {
  QUICK_ADD_REPOSITORY,
  type IQuickAddRepository,
  type QuickProduct,
  type ToCompleteRow,
} from './repositories/quick-add-repository.interface';

/** Origine écrite sur l'achat créé tout seul par « Ajouter du stock ». */
export const QUICK_PURCHASE_ORIGIN = 'AJOUT_RAPIDE';

const COST_FORBIDDEN =
  'Seul le patron peut saisir un prix d’achat ou un fournisseur.';

/**
 * Ajout rapide (ADR 0011) : un produit et son stock en une étape, du stock sur un produit,
 * et la liste « À compléter » du patron. Aucune écriture de stock hors du `StockLedger`.
 */
@Injectable()
export class QuickAddService {
  constructor(
    @Inject(QUICK_ADD_REPOSITORY)
    private readonly repository: IQuickAddRepository,
    private readonly products: ProductsService,
    private readonly purchases: PurchasesService,
  ) {}

  async createProduct(
    current: AuthenticatedUser,
    dto: QuickCreateProductDto,
    now: Date = new Date(),
  ): Promise<QuickAddResultDto> {
    const b = current.boutiqueId;
    this.assertAllowedFields(current, dto);
    if (dto.id !== undefined) {
      // Envoi répété depuis l'appareil : le produit existe déjà, on ne recompte rien.
      const known = await this.repository.findProduct(b, dto.id);
      if (known !== null) return toResult(known, null, null);
    }
    const unit = await this.repository.findUnit(b, dto.unitId);
    if (unit !== null) assertQuantityAllowed(unit, dto.quantite);
    if (dto.ignorerDoublon !== true)
      await this.assertNameFree(current, dto.nom);

    const { quantite, ignorerDoublon: _ignore, ...fields } = dto;
    const seuil =
      fields.seuilAlerte ?? (await this.repository.defaultThreshold(b));
    const coutConnu = (dto.prixAchat ?? 0) > 0;
    // Le patron regarde ce qui manque (prix, seuil) et tout ce qu'un vendeur a ajouté.
    const aCompleter = !coutConnu || seuil <= 0 || current.role === 'VENDEUR';
    let movementId: string | null = null;
    const created = await this.products.create(
      current,
      { ...fields, seuilAlerte: seuil },
      async (tx, productId) => {
        movementId = await this.repository.recordStartingStock(tx, {
          boutiqueId: b,
          productId,
          userId: current.userId,
          deviceId: current.deviceId,
          quantite,
          coutConnu,
          aCompleter,
          now,
        });
      },
    );
    return {
      productId: created.id,
      nom: created.nom,
      unite: created.unite.nom,
      stock: created.stock,
      mouvementId: movementId,
      achatId: null,
      coutConnu,
      aCompleter,
    };
  }

  async addStock(
    current: AuthenticatedUser,
    dto: QuickAddStockDto,
    now: Date = new Date(),
  ): Promise<QuickAddResultDto> {
    const b = current.boutiqueId;
    this.assertStockFieldsAllowed(current, dto);
    const product = await this.repository.findProduct(b, dto.productId);
    if (product === null || !product.actif) {
      throw new NotFoundException('Produit introuvable ou désactivé.');
    }
    const done =
      dto.id === undefined
        ? null
        : await this.repository.findMovement(b, dto.id);
    if (done !== null) return toResult(product, done.id, null);
    const { packagingId, perUnit } = await this.resolveUnit(
      current,
      product,
      dto,
    );
    if ((dto.prixUnitaire ?? 0) > 0) {
      return this.addWithPrice(current, dto, packagingId, perUnit, now);
    }
    const movementId = await this.repository.recordArrival({
      boutiqueId: b,
      productId: product.id,
      userId: current.userId,
      deviceId: current.deviceId,
      ...(dto.id !== undefined ? { id: dto.id } : {}),
      quantite: Math.round(dto.quantite * perUnit * 1000) / 1000,
      now,
    });
    return this.resultOf(b, product.id, movementId, null);
  }

  private assertStockFieldsAllowed(
    current: AuthenticatedUser,
    dto: QuickAddStockDto,
  ): void {
    const sendsCost =
      dto.prixUnitaire !== undefined || dto.supplierId !== undefined;
    if (sendsCost && !hasPermission(current.role, 'products.read-cost')) {
      throw new ForbiddenException(COST_FORBIDDEN);
    }
  }

  /** L'unité ou le conditionnement choisi, et combien d'unités de base il vaut. */
  private async resolveUnit(
    current: AuthenticatedUser,
    product: QuickProduct,
    dto: QuickAddStockDto,
  ): Promise<{ packagingId: string | null; perUnit: number }> {
    if (dto.packagingId === undefined || dto.packagingId === null) {
      assertQuantityAllowed(product.unite, dto.quantite);
      return { packagingId: null, perUnit: 1 };
    }
    const packaging = await this.repository.findPackaging(
      current.boutiqueId,
      product.id,
      dto.packagingId,
    );
    if (packaging === null) {
      throw new BadRequestException(
        'Conditionnement introuvable pour ce produit.',
      );
    }
    assertQuantityAllowed({ ...product.unite, decimale: false }, dto.quantite);
    return { packagingId: packaging.id, perUnit: packaging.quantiteBase };
  }

  /** Patron avec prix : un achat « arrivé et payé », par le chemin existant (coût de revient, historique). */
  private async addWithPrice(
    current: AuthenticatedUser,
    dto: QuickAddStockDto,
    packagingId: string | null,
    perUnit: number,
    now: Date,
  ): Promise<QuickAddResultDto> {
    const price = dto.prixUnitaire ?? 0;
    const total = planLine(dto.quantite, price, perUnit).coutTotal;
    const purchase = await this.purchases.create(
      current,
      {
        ...(dto.id !== undefined ? { id: dto.id } : {}),
        ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
        lignes: [
          {
            productId: dto.productId,
            packagingId,
            nbConditionnements: dto.quantite,
            coutConditionnement: price,
          },
        ],
        paiement: { montant: Number(total), moyen: 'ESPECES' },
        reception: {},
      },
      now,
      QUICK_PURCHASE_ORIGIN,
    );
    return this.resultOf(current.boutiqueId, dto.productId, null, purchase.id);
  }

  async toComplete(
    current: AuthenticatedUser,
    query: ToCompleteQueryDto,
  ): Promise<PaginatedResult<ToCompleteItemDto>> {
    const rows = await this.repository.listToComplete(current.boutiqueId);
    const items = rows
      .map(toItem)
      .filter(
        (item) =>
          query.raison === undefined || item.raisons.includes(query.raison),
      );
    const start = (query.page - 1) * query.limit;
    return new PaginatedResult({
      items: items.slice(start, start + query.limit),
      total: items.length,
      page: query.page,
      limit: query.limit,
    });
  }

  async defaultThreshold(
    current: AuthenticatedUser,
  ): Promise<QuickAddSettingsDto> {
    return {
      seuilParDefaut: await this.repository.defaultThreshold(
        current.boutiqueId,
      ),
    };
  }

  async setDefaultThreshold(
    current: AuthenticatedUser,
    dto: QuickAddSettingsDto,
  ): Promise<QuickAddSettingsDto> {
    await this.repository.setDefaultThreshold(
      current.boutiqueId,
      dto.seuilParDefaut,
    );
    return { seuilParDefaut: dto.seuilParDefaut };
  }

  async markSeen(current: AuthenticatedUser, id: string): Promise<void> {
    const done = await this.repository.markSeen(
      current.boutiqueId,
      current.userId,
      current.deviceId,
      id,
    );
    if (!done) throw new NotFoundException('Produit introuvable.');
  }

  /** Le vendeur ne saisit ni coût, ni prix de vente, ni fournisseur : refusé même envoyé à la main. */
  private assertAllowedFields(
    current: AuthenticatedUser,
    dto: QuickCreateProductDto,
  ): void {
    if (hasPermission(current.role, 'products.read-cost')) return;
    if (dto.prixAchat !== undefined)
      throw new ForbiddenException(COST_FORBIDDEN);
    const pricing =
      (dto.prixVente ?? null) !== null ||
      (dto.prixMin ?? null) !== null ||
      (dto.prixMinGros ?? null) !== null ||
      (dto.supplierId ?? null) !== null;
    if (pricing) {
      throw new ForbiddenException(
        'Seul le patron peut fixer les prix de vente, les minimums et le fournisseur.',
      );
    }
  }

  private async assertNameFree(
    current: AuthenticatedUser,
    nom: string,
  ): Promise<void> {
    const same = await this.repository.findActiveByName(
      current.boutiqueId,
      nom,
    );
    if (same === null) return;
    throw new AppException({
      code: ErrorCode.PRODUCT_NAME_EXISTS,
      status: HttpStatus.CONFLICT,
      message: `« ${same.nom} » existe déjà.`,
      details: { productId: same.id, nom: same.nom },
    });
  }

  private async resultOf(
    boutiqueId: string,
    productId: string,
    movementId: string | null,
    purchaseId: string | null,
  ): Promise<QuickAddResultDto> {
    const product = await this.repository.findProduct(boutiqueId, productId);
    if (product === null) throw new NotFoundException('Produit introuvable.');
    return toResult(product, movementId, purchaseId);
  }
}

function toResult(
  product: QuickProduct,
  movementId: string | null,
  purchaseId: string | null,
): QuickAddResultDto {
  return {
    productId: product.id,
    nom: product.nom,
    unite: product.unite.nom,
    stock: product.stock,
    mouvementId: movementId,
    achatId: purchaseId,
    coutConnu: product.coutConnu,
    aCompleter: product.aCompleter,
  };
}

function toItem(row: ToCompleteRow): ToCompleteItemDto {
  const raisons: ToCompleteReason[] = [];
  if (!row.coutConnu) raisons.push('SANS_PRIX_ACHAT');
  if (row.seuilAlerte <= 0) raisons.push('SANS_SEUIL');
  const entry = row.derniereEntree;
  if (entry !== null && entry.motif === 'ARRIVAGE')
    raisons.push('ARRIVAGE_A_VERIFIER');
  else if (entry !== null && entry.parVendeur)
    raisons.push('AJOUT_PAR_VENDEUR');
  return {
    id: row.id,
    nom: row.nom,
    imageUrl: row.imageUrl,
    unite: row.unite,
    stock: row.stock,
    seuilAlerte: row.seuilAlerte,
    raisons,
    ajoutePar: entry !== null && entry.parVendeur ? entry.userNom : null,
    ajouteLe: entry === null ? null : entry.occurredAt.toISOString(),
  };
}
