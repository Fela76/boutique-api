import { Inject, Injectable } from '@nestjs/common';
import { productImageUrl } from '../../common/images/product-image-url';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  ReorderDto,
  ReorderGroupDto,
  ReorderLineDto,
  ReorderQueryDto,
} from './dto/reorder.dto';
import {
  REORDER_REPOSITORY,
  type IReorderRepository,
  type ReorderRow,
} from './repositories/reorder-repository.interface';
import { stockState, suggestedOrderQuantity } from './stock-rules';

const SANS_FOURNISSEUR = 'sans-fournisseur';

/** Le coût d'une proposition n'est pas connu quand le produit n'a pas de coût de revient. */
function estimatedCost(row: ReorderRow, quantiteBase: number): number | null {
  return row.coutRevient === 0n
    ? null
    : Math.round(quantiteBase * Number(row.coutRevient));
}

function toLine(row: ReorderRow): ReorderLineDto {
  const perPackaging = row.packaging?.quantiteBase ?? 1;
  const count = suggestedOrderQuantity(
    row.quantite,
    row.seuilAlerte,
    perPackaging,
  );
  const quantiteBase = Math.round(count * perPackaging * 1000) / 1000;
  return {
    productId: row.productId,
    nom: row.nom,
    imageUrl: productImageUrl(row.productId, row.imageUrl),
    categorie: row.category,
    unite: row.unit,
    stock: row.quantite,
    seuilAlerte: row.seuilAlerte,
    etat: stockState(row.quantite, row.seuilAlerte),
    proposition: {
      quantite: count,
      conditionnement: row.packaging,
      quantiteBase,
    },
    cout: estimatedCost(row, quantiteBase),
  };
}

/** Le plus urgent d'abord : le stock le plus bas par rapport à son seuil, puis le nom. */
function byUrgency(a: ReorderRow, b: ReorderRow): number {
  const ratio = (row: ReorderRow): number =>
    row.quantite / Math.max(1, row.seuilAlerte);
  return ratio(a) - ratio(b) || a.nom.localeCompare(b.nom, 'fr');
}

/** À commander (STK-04) : ce qui est au seuil ou en dessous, groupé par fournisseur principal. */
@Injectable()
export class StockReorderService {
  constructor(
    @Inject(REORDER_REPOSITORY) private readonly repository: IReorderRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ReorderQueryDto,
  ): Promise<ReorderDto> {
    const rows = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.supplierId !== undefined
        ? { supplierId: query.supplierId }
        : {}),
      ...(query.sansFournisseur === true ? { withoutSupplier: true } : {}),
    });

    const byGroup = new Map<string, ReorderRow[]>();
    for (const row of rows) {
      const key = row.supplier?.id ?? SANS_FOURNISSEUR;
      byGroup.set(key, [...(byGroup.get(key) ?? []), row]);
    }
    const groupes = [...byGroup.entries()]
      .map(([key, members]) => toGroup(key, members))
      // Les fournisseurs par ordre alphabétique, « Sans fournisseur » en dernier.
      .sort(
        (a, b) =>
          Number(a.fournisseurId === null) - Number(b.fournisseurId === null) ||
          (a.fournisseur ?? '').localeCompare(b.fournisseur ?? '', 'fr'),
      );
    return {
      produits: rows.length,
      total: groupes.reduce((sum, group) => sum + group.total, 0),
      groupes,
    };
  }
}

function toGroup(key: string, members: ReorderRow[]): ReorderGroupDto {
  const lignes = [...members].sort(byUrgency).map(toLine);
  return {
    fournisseurId: key === SANS_FOURNISSEUR ? null : key,
    fournisseur: members[0]?.supplier?.nom ?? null,
    produits: lignes.length,
    total: lignes.reduce((sum, line) => sum + (line.cout ?? 0), 0),
    lignes,
  };
}
