import { stockState } from '../stock/stock-rules';
import type {
  ProductResponseDto,
  ScannedPackagingDto,
} from './dto/product.dto';
import type {
  ProductRow,
  ScannedPackaging,
} from './repositories/products-repository.interface';

/**
 * Réponse d'un produit. Les coûts (prix d'achat, coût de revient) n'y figurent
 * que pour qui a `products.read-cost` : sans elle, les champs sont absents,
 * pas à zéro. Les montants sortent en nombre (GNF entiers, sûrs jusqu'à 9 × 10^15).
 */
export function toProductResponse(
  row: ProductRow,
  canReadCost: boolean,
): ProductResponseDto {
  return {
    id: row.id,
    nom: row.nom,
    unite: { id: row.unit.id, nom: row.unit.nom, decimale: row.unit.decimale },
    categorie:
      row.category === null
        ? null
        : { id: row.category.id, nom: row.category.nom },
    fournisseurId: row.supplierId,
    prixVente: row.prixVente === null ? null : Number(row.prixVente),
    prixMin: row.prixMin === null ? null : Number(row.prixMin),
    prixGros: row.prixGros === null ? null : Number(row.prixGros),
    prixMinGros: row.prixMinGros === null ? null : Number(row.prixMinGros),
    ...(canReadCost
      ? {
          prixAchat: Number(row.prixAchat),
          coutRevient: Number(row.coutRevient),
        }
      : {}),
    seuilAlerte: row.seuilAlerte,
    datePeremption:
      row.datePeremption === null
        ? null
        : row.datePeremption.toISOString().slice(0, 10),
    codeBarres: row.codeBarres,
    codeInterne: row.codeInterne,
    imageUrl: row.imageUrl,
    actif: row.actif,
    stock: row.stock,
    etatStock: stockState(row.stock, row.seuilAlerte),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toScannedPackagingResponse(
  packaging: ScannedPackaging,
): ScannedPackagingDto {
  return {
    id: packaging.id,
    nom: packaging.nom,
    quantiteBase: packaging.quantiteBase,
    prixVente:
      packaging.prixVente === null ? null : Number(packaging.prixVente),
    prixMin: packaging.prixMin === null ? null : Number(packaging.prixMin),
    prixGros: packaging.prixGros === null ? null : Number(packaging.prixGros),
    prixMinGros:
      packaging.prixMinGros === null ? null : Number(packaging.prixMinGros),
  };
}
