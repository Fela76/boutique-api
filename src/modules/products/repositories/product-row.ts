import { Prisma } from '@prisma/client';
import type { ProductRow } from './products-repository.interface';

/** Ce que l'on lit d'un produit et comment on le range dans une ligne du repository. */
export const INCLUDE = {
  unit: { select: { id: true, nom: true, decimale: true } },
  category: { select: { id: true, nom: true } },
  stock: { select: { quantite: true } },
} satisfies Prisma.ProductInclude;

export type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof INCLUDE;
}>;

export const toNumber = (value: Prisma.Decimal): number =>
  Number(value.toString());

export const toAmount = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

export function toRow(product: ProductWithRelations): ProductRow {
  return {
    id: product.id,
    nom: product.nom,
    unit: product.unit,
    category: product.category,
    supplierId: product.supplierId,
    prixVente: product.prixVente,
    prixMin: product.prixMin,
    prixMinGros: product.prixMinGros,
    prixAchat: product.prixAchat,
    coutRevient: product.coutRevient,
    seuilAlerte: toNumber(product.seuilAlerte),
    datePeremption: product.datePeremption,
    codeBarres: product.codeBarres,
    codeInterne: product.codeInterne,
    imageUrl: product.imageUrl,
    actif: product.actif,
    stock: product.stock === null ? 0 : toNumber(product.stock.quantite),
    createdAt: product.createdAt,
  };
}
