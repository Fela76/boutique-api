import type { CatalogItemDto } from './dto/catalog.dto';
import type { CatalogRow } from './repositories/products-repository.interface';

/**
 * Un produit du catalogue tel qu'il part vers un appareil. Les coûts (prix
 * d'achat, coût de revient) n'y figurent que pour `products.read-cost` : un
 * vendeur ne les reçoit jamais, donc ils ne sont jamais copiés sur son appareil
 * (SYN-04). Les montants sortent en nombre (GNF entiers).
 */
export function toCatalogItem(
  row: CatalogRow,
  canReadCost: boolean,
): CatalogItemDto {
  return {
    id: row.id,
    nom: row.nom,
    unitId: row.unitId,
    categoryId: row.categoryId,
    supplierId: row.supplierId,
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
    codeBarres: row.codeBarres,
    imageUrl: row.imageUrl,
    createdAt: row.createdAt.toISOString(),
    stock: row.stock,
    conditionnements: row.packagings.map((packaging) => ({
      id: packaging.id,
      nom: packaging.nom,
      quantiteBase: packaging.quantiteBase,
      prixVente:
        packaging.prixVente === null ? null : Number(packaging.prixVente),
      prixMin: packaging.prixMin === null ? null : Number(packaging.prixMin),
      prixGros: packaging.prixGros === null ? null : Number(packaging.prixGros),
      prixMinGros:
        packaging.prixMinGros === null ? null : Number(packaging.prixMinGros),
      codeBarres: packaging.codeBarres,
    })),
  };
}
