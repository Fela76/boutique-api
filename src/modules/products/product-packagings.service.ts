import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  PackagingResponseDto,
  ReplacePackagingsDto,
} from './dto/packaging.dto';
import { unitPriceFromPackaging } from './packaging';
import {
  assertNoDuplicates,
  buildPlan,
  normalizeInput,
  type PackagingInput,
} from './packaging-plan';
import {
  PACKAGINGS_REPOSITORY,
  type IPackagingsRepository,
  type PackagingRow,
} from './repositories/packagings-repository.interface';
import {
  PRODUCTS_REPOSITORY,
  type IProductsRepository,
  type ProductRow,
} from './repositories/products-repository.interface';

/** Conditionnements d'un produit (PRD-08, PRD-09 ; RG-15, RG-21 ; ADR 0007). */
@Injectable()
export class ProductPackagingsService {
  constructor(
    @Inject(PRODUCTS_REPOSITORY) private readonly products: IProductsRepository,
    @Inject(PACKAGINGS_REPOSITORY)
    private readonly packagings: IPackagingsRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    productId: string,
  ): Promise<PackagingResponseDto[]> {
    await this.requireProduct(current, productId);
    const rows = await this.packagings.list(productId, current.boutiqueId);
    return toResponses(rows);
  }

  /** Remplace la liste : la requête décrit l'état voulu, le reste est désactivé. */
  async replace(
    current: AuthenticatedUser,
    productId: string,
    dto: ReplacePackagingsDto,
  ): Promise<PackagingResponseDto[]> {
    const product = await this.requireProduct(current, productId);
    const inputs = dto.conditionnements.map(normalizeInput);
    assertNoDuplicates(inputs, productId);
    const existing = await this.packagings.list(productId, current.boutiqueId);
    const plan = buildPlan(existing, inputs);
    await this.assertCodesFree(current, product, inputs);
    const rows = await this.packagings.apply(
      productId,
      current.boutiqueId,
      plan,
    );
    return toResponses(rows);
  }

  private async requireProduct(
    current: AuthenticatedUser,
    productId: string,
  ): Promise<ProductRow> {
    const product = await this.products.findById(productId, current.boutiqueId);
    if (product === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    return product;
  }

  /** RG-15 : un code n'appartient qu'à un produit actif (ou à l'un de ses conditionnements). */
  private async assertCodesFree(
    current: AuthenticatedUser,
    product: ProductRow,
    inputs: readonly PackagingInput[],
  ): Promise<void> {
    if (!product.actif) return;
    for (const { codeBarres } of inputs) {
      if (codeBarres === null) continue;
      const owner =
        codeBarres === product.codeBarres
          ? { productId: product.id, nom: product.nom }
          : await this.products.findBarcodeOwner(
              current.boutiqueId,
              codeBarres,
              product.id,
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
}

function toResponses(rows: readonly PackagingRow[]): PackagingResponseDto[] {
  return rows
    .filter((row) => row.actif)
    .map((row) => {
      const prixVente = row.prixVente === null ? null : Number(row.prixVente);
      return {
        id: row.id,
        nom: row.nom,
        quantiteBase: row.quantiteBase,
        prixVente,
        prixMin: row.prixMin === null ? null : Number(row.prixMin),
        prixGros: row.prixGros === null ? null : Number(row.prixGros),
        prixMinGros: row.prixMinGros === null ? null : Number(row.prixMinGros),
        prixParUnite:
          prixVente === null
            ? null
            : unitPriceFromPackaging(prixVente, row.quantiteBase),
        codeBarres: row.codeBarres,
      };
    });
}
