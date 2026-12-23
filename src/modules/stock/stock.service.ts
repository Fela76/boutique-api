import { Inject, Injectable } from '@nestjs/common';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import { productImageUrl } from '../../common/images/product-image-url';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  ListStockQueryDto,
  StockItemDto,
  StockSummaryDto,
} from './dto/stock.dto';
import {
  STOCK_REPOSITORY,
  type IStockRepository,
  type StockRow,
} from './repositories/stock-repository.interface';
import { SOON_EXPIRED_DAYS, isSoonExpired, stockState } from './stock-rules';

const DAY_MS = 24 * 60 * 60 * 1000;
const SANS_CATEGORIE = 'Sans catégorie';

/** Fin de la fenêtre « bientôt périmé » : aujourd'hui + 30 jours. */
function expiryLimit(now: Date): Date {
  return new Date(now.getTime() + SOON_EXPIRED_DAYS * DAY_MS);
}

/** Valeur au coût de revient : le stock négatif ou vide ne vaut rien (architecture-v1). */
function stockValue(quantite: number, coutRevient: bigint): number {
  return quantite > 0 ? Math.round(quantite * Number(coutRevient)) : 0;
}

function toItem(row: StockRow, now: Date): StockItemDto {
  return {
    productId: row.productId,
    nom: row.nom,
    imageUrl: productImageUrl(row.productId, row.imageUrl),
    unite: row.unit,
    categorie: row.category,
    fournisseurId: row.supplierId,
    stock: row.quantite,
    seuilAlerte: row.seuilAlerte,
    etat: stockState(row.quantite, row.seuilAlerte),
    bientotPerime: isSoonExpired(row.quantite, row.datePeremption, now),
    datePeremption:
      row.datePeremption === null
        ? null
        : row.datePeremption.toISOString().slice(0, 10),
    valeur: stockValue(row.quantite, row.coutRevient),
    conditionnements: row.packagings,
  };
}

/** Stock : STK-01 et STK-09. La valeur n'est visible qu'avec `stock.read` (admin). */
@Injectable()
export class StockService {
  constructor(
    @Inject(STOCK_REPOSITORY) private readonly repository: IStockRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListStockQueryDto,
    now: Date = new Date(),
  ): Promise<PaginatedResult<StockItemDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.categoryId !== undefined
        ? { categoryId: query.categoryId }
        : {}),
      ...(query.supplierId !== undefined
        ? { supplierId: query.supplierId }
        : {}),
      ...(query.sansFournisseur === true ? { withoutSupplier: true } : {}),
      ...(query.etatStock !== undefined ? { state: query.etatStock } : {}),
      ...(query.bientotPerime === true
        ? { expiresBefore: expiryLimit(now) }
        : {}),
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      skip: query.skip,
      take: query.limit,
    });
    return new PaginatedResult({
      items: items.map((row) => toItem(row, now)),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async summary(
    current: AuthenticatedUser,
    now: Date = new Date(),
  ): Promise<StockSummaryDto> {
    const rows = await this.repository.summary(
      current.boutiqueId,
      expiryLimit(now),
    );
    const sum = (pick: (row: (typeof rows)[number]) => number): number =>
      rows.reduce((total, row) => total + pick(row), 0);
    return {
      valeurTotale: rows.reduce((total, row) => total + Number(row.valeur), 0),
      produits: sum((row) => row.produits),
      etats: {
        normal: sum((row) => row.normal),
        faible: sum((row) => row.faible),
        epuise: sum((row) => row.epuise),
        negatif: sum((row) => row.negatif),
      },
      bientotPerimes: sum((row) => row.bientotPerimes),
      aCommander: sum((row) => row.faible + row.epuise + row.negatif),
      parCategorie: rows.map((row) => ({
        categoryId: row.categoryId,
        nom: row.categoryNom ?? SANS_CATEGORIE,
        produits: row.produits,
        valeur: Number(row.valeur),
      })),
    };
  }
}
