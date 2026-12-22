import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { indicativePrice, minimumPrice, type Tarif } from './sale-price';
import type { SellableProduct } from './repositories/sales-repository.interface';

const nullable = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

export function priced<
  T extends {
    prixVente: bigint | null;
    prixMin: bigint | null;
    prixMinGros: bigint | null;
  },
>(
  row: T,
): Omit<T, 'prixVente' | 'prixMin' | 'prixMinGros'> & {
  prixVente: number | null;
  prixMin: number | null;
  prixMinGros: number | null;
} {
  return {
    ...row,
    prixVente: nullable(row.prixVente),
    prixMin: nullable(row.prixMin),
    prixMinGros: nullable(row.prixMinGros),
  };
}

type Packaging = SellableProduct['packagings'][number];

export interface LinePrice {
  tarif: Tarif;
  /** Prix de la fiche (ou du conditionnement), `null` s'il n'y en a pas. */
  listed: number | null;
  minimum: number | null;
  /** Prix retenu : celui saisi à la vente, sinon celui de la fiche. */
  price: number;
}

/** Le prix d'une ligne de vente : tarif, prix de la fiche, minimum, et prix négocié (ADR 0010). */
export function resolveLinePrice(
  product: SellableProduct,
  packaging: Packaging | null,
  input: { tarif?: Tarif | undefined; prixUnitaire?: number | undefined },
): LinePrice {
  const tarif = input.tarif ?? 'DETAIL';
  const listed = indicativePrice(
    priced(product),
    packaging === null ? null : priced(packaging),
  );
  const minimum = minimumPrice(
    priced(product),
    packaging === null ? null : priced(packaging),
    tarif,
  );
  const price = input.prixUnitaire ?? listed;
  if (price === null) {
    throw new AppException({
      code: ErrorCode.PRICE_REQUIRED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `« ${product.nom} » n'a pas de prix : indiquez le prix de vente.`,
      details: { productId: product.id },
    });
  }
  return { tarif, listed, minimum, price };
}
