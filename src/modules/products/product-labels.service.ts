import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { normalizeName } from '../../common/text/normalize-name';
import type { AuthenticatedUser } from '../../types/auth';
import type { LabelsQueryDto } from './dto/labels.dto';
import { BarcodeRenderError, renderBarcode } from './labels/barcode-image';
import { buildLabelsPdf } from './labels/labels-pdf';
import { packagingSalePrice } from './packaging';
import {
  PACKAGINGS_REPOSITORY,
  type IPackagingsRepository,
} from './repositories/packagings-repository.interface';
import {
  PRODUCTS_REPOSITORY,
  type IProductsRepository,
} from './repositories/products-repository.interface';

export interface LabelsFile {
  pdf: Buffer;
  filename: string;
}

const NO_BARCODE =
  "Ce produit n'a pas de code-barres : générez d'abord un code interne.";

/** Étiquettes imprimables (PRD-04) : nom, prix et code-barres, en PDF A4. */
@Injectable()
export class ProductLabelsService {
  constructor(
    @Inject(PRODUCTS_REPOSITORY) private readonly products: IProductsRepository,
    @Inject(PACKAGINGS_REPOSITORY)
    private readonly packagings: IPackagingsRepository,
  ) {}

  async generate(
    current: AuthenticatedUser,
    productId: string,
    query: LabelsQueryDto,
  ): Promise<LabelsFile> {
    const product = await this.products.findById(productId, current.boutiqueId);
    if (product === null) {
      throw new NotFoundException('Produit introuvable.');
    }

    let title = product.nom;
    let price = product.prixVente === null ? null : Number(product.prixVente);
    let code = product.codeBarres;
    if (query.packagingId !== undefined) {
      const rows = await this.packagings.list(productId, current.boutiqueId);
      const packaging = rows.find(
        (row) => row.id === query.packagingId && row.actif,
      );
      if (packaging === undefined) {
        throw new NotFoundException('Conditionnement introuvable.');
      }
      title = `${product.nom} — ${packaging.nom}`;
      price =
        packaging.prixVente !== null
          ? Number(packaging.prixVente)
          : price === null
            ? null
            : packagingSalePrice(packaging.quantiteBase, price, null);
      code = packaging.codeBarres;
    }
    if (code === null) {
      throw new UnprocessableEntityException(NO_BARCODE);
    }
    if (price === null) {
      throw new UnprocessableEntityException(
        'Ce produit n’a pas de prix de vente : ajoutez-en un pour imprimer son étiquette.',
      );
    }

    try {
      const barcode = await renderBarcode(code);
      const pdf = await buildLabelsPdf({ title, price, barcode }, query.copies);
      return { pdf, filename: `etiquettes-${slug(title)}.pdf` };
    } catch (error) {
      if (error instanceof BarcodeRenderError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }
}

/** « Eau minérale 1,5 l » → `eau-minerale-1-5-l` : un nom de fichier sûr. */
function slug(text: string): string {
  const base = normalizeName(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base === '' ? 'produit' : base;
}
