import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IMAGE_STORAGE,
  isDataImage,
  type IImageStorage,
} from '../../common/images/image-storage';
import { hasPermission } from '../../common/access/permission-catalog';
import { toCatalogItem } from './catalog-mapper';
import type { CatalogItemDto, CatalogQueryDto } from './dto/catalog.dto';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import {
  decodeDataImage,
  isServedProductImage,
} from '../../common/images/product-image-url';
import type { AuthenticatedUser } from '../../types/auth';
import {
  PRODUCT_SORT_KEYS,
  type CreateProductDto,
  ListProductsQueryDto,
  ProductResponseDto,
  ScanResultDto,
  UpdateProductDto,
} from './dto/product.dto';
import {
  toProductResponse,
  toScannedPackagingResponse,
} from './product-mapper';
import {
  PRODUCTS_REPOSITORY,
  type IProductsRepository,
  type ProductChanges,
  type ProductRow,
  type ProductSortKey,
} from './repositories/products-repository.interface';

/** Produits : PRD-01, PRD-02, PRD-05, PRD-06. Rien ne s'efface : un produit se désactive. */
@Injectable()
export class ProductsService {
  constructor(
    @Inject(PRODUCTS_REPOSITORY)
    private readonly repository: IProductsRepository,
    @Inject(IMAGE_STORAGE) private readonly images: IImageStorage,
  ) {}

  /** Une photo prise sur l'appareil part au service d'images ; on ne garde que son adresse. */
  private async resolveImage(
    value: string | null | undefined,
  ): Promise<string | null | undefined> {
    // L'adresse que l'API a elle-même rendue revient telle quelle du formulaire : rien à changer.
    if (isServedProductImage(value)) return undefined;
    return isDataImage(value) ? this.images.store(value) : value;
  }

  async list(
    current: AuthenticatedUser,
    query: ListProductsQueryDto,
  ): Promise<PaginatedResult<ProductResponseDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.categoryId !== undefined
        ? { categoryId: query.categoryId }
        : {}),
      ...(query.supplierId !== undefined
        ? { supplierId: query.supplierId }
        : {}),
      ...(query.sansFournisseur === true ? { withoutSupplier: true } : {}),
      ...(query.etatStock !== undefined ? { stockState: query.etatStock } : {}),
      ...(query.actif !== undefined ? { actif: query.actif } : {}),
      sortBy: toSortKey(query.sortBy),
      sortOrder: query.sortOrder,
      skip: query.skip,
      take: query.limit,
    });
    const showCost = canReadCost(current);
    return new PaginatedResult({
      items: items.map((row) => toProductResponse(row, showCost)),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  /** La photo d'un produit : octets à servir, ou adresse externe vers laquelle renvoyer. */
  async image(
    current: AuthenticatedUser,
    id: string,
  ): Promise<{ mime: string; bytes: Buffer } | { redirect: string }> {
    const stored = await this.repository.findImage(id, current.boutiqueId);
    if (stored === undefined || stored === null) {
      throw new NotFoundException('Photo introuvable.');
    }
    if (!isDataImage(stored)) return { redirect: stored };
    const decoded = decodeDataImage(stored);
    if (decoded === null) throw new NotFoundException('Photo illisible.');
    return decoded;
  }

  async get(
    current: AuthenticatedUser,
    id: string,
  ): Promise<ProductResponseDto> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return toProductResponse(row, canReadCost(current));
  }

  /**
   * Le catalogue actif, par pages de 500 : de quoi copier toute la boutique sur un
   * appareil qui travaillera sans Internet (SYN-03). Sans `products.read-cost`, aucun coût.
   */
  async catalog(
    current: AuthenticatedUser,
    query: CatalogQueryDto,
  ): Promise<PaginatedResult<CatalogItemDto>> {
    const { items, total } = await this.repository.listCatalog(
      current.boutiqueId,
      { skip: query.skip, take: query.limit },
    );
    const showCost = canReadCost(current);
    return new PaginatedResult({
      items: items.map((row) => toCatalogItem(row, showCost)),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  /** Scan d'un code : celui du produit, ou celui d'un de ses conditionnements. */
  async findByBarcode(
    current: AuthenticatedUser,
    code: string,
  ): Promise<ScanResultDto> {
    const found = await this.repository.findActiveByBarcode(
      current.boutiqueId,
      code.trim(),
    );
    if (found === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return {
      produit: toProductResponse(found.product, canReadCost(current)),
      conditionnement:
        found.packaging === null
          ? null
          : toScannedPackagingResponse(found.packaging),
    };
  }

  /**
   * PRD-03 : un code EAN-13 interne (préfixe 2) pour un produit qui n'en a pas.
   * Un produit qui a déjà un code le garde : on ne l'écrase jamais.
   */
  async generateInternalCode(
    current: AuthenticatedUser,
    id: string,
  ): Promise<ProductResponseDto> {
    const existing = await this.repository.findById(id, current.boutiqueId);
    if (existing === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    if (existing.codeBarres !== null) {
      throw new ConflictException('Ce produit a déjà un code-barres.');
    }
    const row = await this.repository.assignInternalCode(
      id,
      current.boutiqueId,
    );
    if (row === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return toProductResponse(row, canReadCost(current));
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateProductDto,
  ): Promise<ProductResponseDto> {
    if (dto.id !== undefined) {
      // Rejeu d'une création faite sur l'appareil : le même produit.
      const known = await this.repository.findById(dto.id, current.boutiqueId);
      if (known !== null) return toProductResponse(known, canReadCost(current));
    }
    const nom = dto.nom.trim();
    if (nom.length < 2) {
      throw new BadRequestException('Le nom doit avoir au moins 2 caractères.');
    }
    const unit = await this.repository.findUnit(dto.unitId, current.boutiqueId);
    if (unit === null || !unit.actif) {
      throw new BadRequestException('Unité introuvable ou désactivée.');
    }
    await this.assertCategory(current, dto.categoryId);
    await this.assertSupplier(current, dto.supplierId);
    const seuilAlerte = dto.seuilAlerte ?? 0;
    assertQuantityAllowed(unit, seuilAlerte);
    const codeBarres = cleanCode(dto.codeBarres);
    if (codeBarres !== null) {
      await this.assertBarcodeFree(current, codeBarres);
    }
    const row = await this.repository.create(
      current.boutiqueId,
      current.userId,
      {
        ...(dto.id !== undefined ? { id: dto.id } : {}),
        nom,
        unitId: unit.id,
        categoryId: dto.categoryId ?? null,
        supplierId: dto.supplierId ?? null,
        prixVente: toAmount(dto.prixVente),
        prixMin: toAmount(dto.prixMin),
        prixMinGros: toAmount(dto.prixMinGros),
        prixAchat: BigInt(dto.prixAchat ?? 0),
        seuilAlerte,
        datePeremption: toDate(dto.datePeremption),
        codeBarres,
        imageUrl: (await this.resolveImage(dto.imageUrl)) ?? null,
      },
    );
    return toProductResponse(row, canReadCost(current));
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateProductDto,
  ): Promise<ProductResponseDto> {
    const existing = await this.repository.findById(id, current.boutiqueId);
    if (existing === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    const changes = await this.buildChanges(current, existing, dto);
    const priceChanged =
      (changes.prixVente !== undefined &&
        changes.prixVente !== existing.prixVente) ||
      (changes.prixMin !== undefined && changes.prixMin !== existing.prixMin) ||
      (changes.prixMinGros !== undefined &&
        changes.prixMinGros !== existing.prixMinGros) ||
      (changes.prixAchat !== undefined &&
        changes.prixAchat !== existing.prixAchat);
    const row = await this.repository.update(
      id,
      current.boutiqueId,
      current.userId,
      changes,
      priceChanged,
    );
    if (row === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return toProductResponse(row, canReadCost(current));
  }

  private async buildChanges(
    current: AuthenticatedUser,
    existing: ProductRow,
    dto: UpdateProductDto,
  ): Promise<ProductChanges> {
    const nom = dto.nom?.trim();
    if (nom !== undefined && nom.length < 2) {
      throw new BadRequestException('Le nom doit avoir au moins 2 caractères.');
    }
    await this.assertReferences(current, dto);
    if (dto.seuilAlerte !== undefined) {
      assertQuantityAllowed(existing.unit, dto.seuilAlerte);
    }
    const codeBarres =
      dto.codeBarres === undefined ? undefined : cleanCode(dto.codeBarres);
    await this.assertBarcodeStillFree(current, existing, dto, codeBarres);
    const image = await this.resolveImage(dto.imageUrl);
    const { imageUrl: _raw, ...rest } = dto;
    return toChanges(
      image === undefined ? rest : { ...rest, imageUrl: image },
      nom,
      codeBarres,
    );
  }

  private async assertReferences(
    current: AuthenticatedUser,
    dto: UpdateProductDto,
  ): Promise<void> {
    if (dto.categoryId !== undefined) {
      await this.assertCategory(current, dto.categoryId);
    }
    if (dto.supplierId !== undefined) {
      await this.assertSupplier(current, dto.supplierId);
    }
  }

  /** RG-15 : le code doit rester libre quand il change, ou quand on réactive le produit. */
  private async assertBarcodeStillFree(
    current: AuthenticatedUser,
    existing: ProductRow,
    dto: UpdateProductDto,
    codeBarres: string | null | undefined,
  ): Promise<void> {
    const finalCode =
      codeBarres === undefined ? existing.codeBarres : codeBarres;
    const finalActif = dto.actif ?? existing.actif;
    const reactivated = dto.actif === true && !existing.actif;
    if (
      finalCode !== null &&
      finalActif &&
      (codeBarres !== undefined || reactivated)
    ) {
      await this.assertBarcodeFree(current, finalCode, existing.id);
    }
  }

  private async assertCategory(
    current: AuthenticatedUser,
    categoryId: string | null | undefined,
  ): Promise<void> {
    if (categoryId === undefined || categoryId === null) return;
    const category = await this.repository.findCategory(
      categoryId,
      current.boutiqueId,
    );
    if (category === null || !category.actif) {
      throw new BadRequestException('Catégorie introuvable ou désactivée.');
    }
  }

  private async assertSupplier(
    current: AuthenticatedUser,
    supplierId: string | null | undefined,
  ): Promise<void> {
    if (supplierId === undefined || supplierId === null) return;
    const supplier = await this.repository.findSupplier(
      supplierId,
      current.boutiqueId,
    );
    if (supplier === null || !supplier.actif) {
      throw new BadRequestException('Fournisseur introuvable ou désactivé.');
    }
  }

  /** RG-15 : un code-barres n'appartient qu'à un produit actif (ou son conditionnement). */
  private async assertBarcodeFree(
    current: AuthenticatedUser,
    code: string,
    excludeProductId?: string,
  ): Promise<void> {
    const owner = await this.repository.findBarcodeOwner(
      current.boutiqueId,
      code,
      excludeProductId,
    );
    if (owner !== null) {
      throw new AppException({
        code: ErrorCode.BARCODE_ALREADY_USED,
        status: HttpStatus.CONFLICT,
        message: `Ce code-barres est déjà utilisé par « ${owner.nom} ».`,
        details: { productId: owner.productId },
      });
    }
  }
}

function canReadCost(current: AuthenticatedUser): boolean {
  return hasPermission(current.role, 'products.read-cost');
}

/** RG-17 : une quantité décimale n'a de sens que pour une unité au poids, au volume ou à la longueur. */
function assertQuantityAllowed(
  unit: { nom: string; decimale: boolean },
  quantity: number,
): void {
  if (!unit.decimale && !Number.isInteger(quantity)) {
    throw new AppException({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `L'unité « ${unit.nom} » se compte en entiers : ${quantity} n'est pas permis.`,
      details: { unit: unit.nom },
    });
  }
}

function cleanCode(code: string | null | undefined): string | null {
  const trimmed = code?.trim();
  return trimmed === undefined || trimmed === '' ? null : trimmed;
}

function toAmount(value: number | null | undefined): bigint | null {
  return value === undefined || value === null ? null : BigInt(value);
}

function toDate(value: string | null | undefined): Date | null {
  return value === undefined || value === null ? null : new Date(value);
}

function toChanges(
  dto: UpdateProductDto,
  nom: string | undefined,
  codeBarres: string | null | undefined,
): ProductChanges {
  return {
    ...(nom !== undefined ? { nom } : {}),
    ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
    ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
    ...(dto.prixVente !== undefined
      ? { prixVente: toAmount(dto.prixVente) }
      : {}),
    ...(dto.prixMin !== undefined ? { prixMin: toAmount(dto.prixMin) } : {}),
    ...(dto.prixMinGros !== undefined
      ? { prixMinGros: toAmount(dto.prixMinGros) }
      : {}),
    ...(dto.prixAchat !== undefined
      ? { prixAchat: BigInt(dto.prixAchat) }
      : {}),
    ...(dto.seuilAlerte !== undefined ? { seuilAlerte: dto.seuilAlerte } : {}),
    ...(dto.datePeremption !== undefined
      ? { datePeremption: toDate(dto.datePeremption) }
      : {}),
    ...(codeBarres !== undefined ? { codeBarres, codeInterne: false } : {}),
    ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
    ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
  };
}

function toSortKey(value: string | undefined): ProductSortKey {
  if (value === undefined) return 'nom';
  if (!PRODUCT_SORT_KEYS.includes(value as ProductSortKey)) {
    throw new BadRequestException(
      `Tri impossible sur « ${value} » : ${PRODUCT_SORT_KEYS.join(', ')}.`,
    );
  }
  return value as ProductSortKey;
}
