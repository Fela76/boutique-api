import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission } from '../../common/access/permission-catalog';
import { productImageUrl } from '../../common/images/product-image-url';
import type { AuthenticatedUser } from '../../types/auth';
import {
  PULL_PAGE_SIZE,
  type PullDto,
  type PullQueryDto,
} from './dto/pull.dto';
import {
  SYNC_PULL_REPOSITORY,
  type Changed,
  type ISyncPullRepository,
} from './repositories/sync-pull-repository.interface';

/** Les lignes d'une page, avec la position de la dernière et si la page est pleine. */
interface Slice<T> {
  rows: Changed<T>[];
  /** Pleine : il peut en rester derrière. */
  full: boolean;
}

function slice<T>(rows: Changed<T>[], limit: number): Slice<T> {
  return { rows, full: rows.length >= limit };
}

/**
 * `GET /sync/pull` (SYN-03) : ce qui a changé depuis le curseur de l'appareil, table par table.
 * Quand une table remplit sa page, le curseur s'arrête à sa dernière ligne et les lignes des
 * autres tables au-delà sont renvoyées au tour suivant : rien n'est sauté. Une ligne reçue deux
 * fois ne gêne pas (l'appareil la remplace). Les coûts n'arrivent que pour `products.read-cost` (SYN-04).
 */
type ProductChange = Awaited<
  ReturnType<ISyncPullRepository['products']>
>[number]['row'];
type PackagingRow = Awaited<
  ReturnType<ISyncPullRepository['packagings']>
>[number]['row'];

/** Un produit tel qu'il part vers l'appareil : coûts seulement pour qui peut les lire, photo sous forme d'adresse. */
function toPullProduct(p: ProductChange, canReadCost: boolean) {
  return {
    id: p.id,
    nom: p.nom,
    categoryId: p.categoryId,
    unitId: p.unitId,
    supplierId: p.supplierId,
    prixVente: p.prixVente === null ? null : Number(p.prixVente),
    prixMin: p.prixMin === null ? null : Number(p.prixMin),
    prixMinGros: p.prixMinGros === null ? null : Number(p.prixMinGros),
    ...(canReadCost
      ? { prixAchat: Number(p.prixAchat), coutRevient: Number(p.coutRevient) }
      : {}),
    seuilAlerte: p.seuilAlerte,
    codeBarres: p.codeBarres,
    imageUrl: productImageUrl(p.id, p.imageUrl),
    actif: p.actif,
    createdAt: p.createdAt.toISOString(),
  };
}

function toPullPackaging(p: PackagingRow) {
  return {
    ...p,
    prixVente: p.prixVente === null ? null : Number(p.prixVente),
    prixMin: p.prixMin === null ? null : Number(p.prixMin),
    prixMinGros: p.prixMinGros === null ? null : Number(p.prixMinGros),
  };
}

@Injectable()
export class SyncPullService {
  constructor(
    @Inject(SYNC_PULL_REPOSITORY)
    private readonly repository: ISyncPullRepository,
  ) {}

  async pull(
    current: AuthenticatedUser,
    query: PullQueryDto,
  ): Promise<PullDto> {
    const since = BigInt(query.since ?? '0');
    const limit = query.limit ?? PULL_PAGE_SIZE;
    const b = current.boutiqueId;
    const [
      boutique,
      device,
      products,
      packagings,
      categories,
      units,
      customers,
      stock,
      deleted,
    ] = await Promise.all([
      this.repository.boutique(b),
      current.deviceId === null
        ? Promise.resolve(null)
        : this.repository.device(b, current.deviceId),
      this.repository.products(b, since, limit),
      this.repository.packagings(b, since, limit),
      this.repository.categories(b, since, limit),
      this.repository.units(b, since, limit),
      this.repository.customers(b, since, limit),
      this.repository.stock(b, since, limit),
      this.repository.deleted(b, since, limit),
    ]);
    if (boutique === null) {
      throw new NotFoundException('Boutique introuvable.');
    }
    const slices = [
      products,
      packagings,
      categories,
      units,
      customers,
      stock,
      deleted,
    ].map((rows) => slice<unknown>(rows, limit));

    // Une table pleine arrête le curseur à sa dernière ligne ; sinon il avance jusqu'au plus récent.
    const fullLasts = slices
      .filter((s) => s.full)
      .map((s) => s.rows[s.rows.length - 1]?.seq ?? since);
    const hasMore = fullLasts.length > 0;
    const allSeqs = slices.flatMap((s) => s.rows.map((r) => r.seq));
    const newest = allSeqs.reduce((max, seq) => (seq > max ? seq : max), since);
    const cursor = hasMore
      ? fullLasts.reduce((min, seq) => (seq < min ? seq : min))
      : newest;
    const upTo = <T>(rows: Changed<T>[]): T[] =>
      rows.filter((r) => r.seq <= cursor).map((r) => r.row);

    const canReadCost = hasPermission(current.role, 'products.read-cost');
    return {
      cursor: String(cursor),
      hasMore,
      boutique,
      appareil: device,
      produits: upTo(products).map((p) => toPullProduct(p, canReadCost)),
      conditionnements: upTo(packagings).map(toPullPackaging),
      categories: upTo(categories),
      unites: upTo(units),
      clients: upTo(customers),
      stocks: upTo(stock),
      supprimes: upTo(deleted),
    };
  }
}
