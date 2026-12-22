import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import { productImageUrl } from '../../common/images/product-image-url';
import type { AuthenticatedUser } from '../../types/auth';
import { inventoryGap } from '../stock/stock-rules';
import type {
  CreateInventoryDto,
  InventoryDetailDto,
  InventoryLineDto,
  InventorySummaryDto,
  ListInventoriesQueryDto,
  RecordInventoryDto,
  SetCountDto,
} from './dto/inventory.dto';
import {
  INVENTORIES_REPOSITORY,
  type EditOutcome,
  type IInventoriesRepository,
  type InventoryDetailRow,
  type InventoryLineRow,
  type InventoryRow,
} from './repositories/inventories-repository.interface';

const clean = (text: string | undefined): string | null => {
  const value = text?.trim();
  return value === undefined || value === '' ? null : value;
};

function toSummary(row: InventoryRow): InventorySummaryDto {
  return {
    id: row.id,
    numero: row.numero,
    statut: row.statut,
    note: row.note,
    creePar: row.creePar,
    validePar: row.validePar,
    produits: row.produits,
    ecarts: row.ecarts,
    valeurEcart: row.valeurEcart === null ? null : Number(row.valeurEcart),
    createdAt: row.createdAt.toISOString(),
    valideLe: row.valideLe?.toISOString() ?? null,
  };
}

/**
 * Une session validée garde les chiffres figés à la validation ; tant qu'elle est
 * ouverte, l'écart se calcule avec le stock à l'heure du comptage et le coût d'aujourd'hui.
 */
export function toLine(
  row: InventoryLineRow,
  validated: boolean,
): InventoryLineDto {
  const frozen =
    validated &&
    row.theoriqueFige !== null &&
    row.ecartFige !== null &&
    row.valeurEcartFige !== null;
  const theorique =
    Math.round((row.stockActuel - row.bougeDepuis) * 1000) / 1000;
  const gap = inventoryGap(
    theorique,
    row.quantiteComptee,
    Number(row.coutRevient),
  );
  return {
    productId: row.productId,
    nom: row.nom,
    imageUrl: productImageUrl(row.productId, row.imageUrl),
    categorie: row.category,
    unite: row.unit.nom,
    decimale: row.unit.decimale,
    quantiteTheorique: frozen ? (row.theoriqueFige ?? 0) : theorique,
    quantiteComptee: row.quantiteComptee,
    ecart: frozen ? (row.ecartFige ?? 0) : gap.ecart,
    valeurEcart: frozen ? Number(row.valeurEcartFige ?? 0n) : gap.valeurEcart,
  };
}

function toDetail(detail: InventoryDetailRow): InventoryDetailDto {
  const validated = detail.inventory.statut === 'VALIDE';
  const lignes = detail.lines.map((line) => toLine(line, validated));
  return {
    ...toSummary(detail.inventory),
    lignes,
    nbEcarts: lignes.filter((line) => line.ecart !== 0).length,
    totalEcart: lignes.reduce((sum, line) => sum + line.valeurEcart, 0),
  };
}

function closed(): AppException {
  return new AppException({
    code: ErrorCode.INVENTORY_CLOSED,
    status: HttpStatus.CONFLICT,
    message: 'Cet inventaire est terminé : il ne se modifie plus.',
  });
}

/** Inventaires (STK-06) : une seule session en cours ; la validation ajuste le stock par des mouvements. */
@Injectable()
export class InventoriesService {
  constructor(
    @Inject(INVENTORIES_REPOSITORY)
    private readonly repository: IInventoriesRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListInventoriesQueryDto,
  ): Promise<PaginatedResult<InventorySummaryDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.statut !== undefined ? { statut: query.statut } : {}),
      sortOrder: query.sortOrder,
      skip: query.skip,
      take: query.limit,
    });
    return new PaginatedResult({
      items: items.map(toSummary),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async get(
    current: AuthenticatedUser,
    id: string,
  ): Promise<InventoryDetailDto> {
    const detail = await this.repository.findById(current.boutiqueId, id);
    if (detail === null) {
      throw new NotFoundException('Inventaire introuvable.');
    }
    return toDetail(detail);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateInventoryDto,
  ): Promise<InventoryDetailDto> {
    const outcome = await this.repository.create(current.boutiqueId, {
      userId: current.userId,
      note: clean(dto.note),
    });
    if (outcome.kind === 'alreadyOpen') {
      throw new AppException({
        code: ErrorCode.INVENTORY_ALREADY_OPEN,
        status: HttpStatus.CONFLICT,
        message:
          'Un inventaire est déjà en cours : terminez-le ou abandonnez-le.',
        details: { inventoryId: outcome.inventoryId },
      });
    }
    return this.get(current, outcome.id);
  }

  async setCount(
    current: AuthenticatedUser,
    id: string,
    productId: string,
    dto: SetCountDto,
    now: Date = new Date(),
  ): Promise<InventoryLineDto> {
    const product = await this.repository.findProduct(
      current.boutiqueId,
      productId,
    );
    if (product === null) {
      throw new NotFoundException('Produit introuvable.');
    }
    if (!product.unit.decimale && !Number.isInteger(dto.quantiteComptee)) {
      throw new AppException({
        code: ErrorCode.DECIMAL_NOT_ALLOWED,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: `L'unité « ${product.unit.nom} » se compte en entiers : ${dto.quantiteComptee} n'est pas permis.`,
        details: { unit: product.unit.nom },
      });
    }
    this.assertEdited(
      await this.repository.setCount(
        current.boutiqueId,
        id,
        productId,
        dto.quantiteComptee,
        now,
      ),
    );
    const detail = await this.get(current, id);
    const line = detail.lignes.find((l) => l.productId === productId);
    if (line === undefined) {
      throw new NotFoundException('Ligne introuvable.');
    }
    return line;
  }

  async removeCount(
    current: AuthenticatedUser,
    id: string,
    productId: string,
  ): Promise<void> {
    this.assertEdited(
      await this.repository.removeCount(current.boutiqueId, id, productId),
    );
  }

  /** Un inventaire fait en entier sans Internet, envoyé au moment où il est validé. */
  async record(
    current: AuthenticatedUser,
    id: string,
    dto: RecordInventoryDto,
    now: Date,
  ): Promise<void> {
    for (const line of dto.lignes) {
      const product = await this.repository.findProduct(
        current.boutiqueId,
        line.productId,
      );
      if (product === null) {
        throw new NotFoundException('Produit introuvable.');
      }
      if (!product.unit.decimale && !Number.isInteger(line.quantiteComptee)) {
        throw new UnprocessableEntityException(
          `L'unité « ${product.unit.nom} » se compte en entiers : ${line.quantiteComptee} n'est pas permis.`,
        );
      }
    }
    await this.repository.record(current.boutiqueId, id, {
      userId: current.userId,
      deviceId: current.deviceId,
      now,
      note: clean(dto.note),
      lines: dto.lignes.map((line) => {
        const at = new Date(line.compteLe);
        return {
          productId: line.productId,
          quantiteComptee: line.quantiteComptee,
          compteLe: at.getTime() < now.getTime() ? at : now,
        };
      }),
    });
  }

  async validate(
    current: AuthenticatedUser,
    id: string,
    now: Date = new Date(),
  ): Promise<InventoryDetailDto> {
    const outcome = await this.repository.validate(current.boutiqueId, id, {
      userId: current.userId,
      deviceId: current.deviceId,
      now,
    });
    if (outcome.kind === 'notFound') {
      throw new NotFoundException('Inventaire introuvable.');
    }
    if (outcome.kind === 'closed') {
      throw closed();
    }
    if (outcome.kind === 'empty') {
      throw new UnprocessableEntityException(
        'Ajoutez au moins un produit compté avant de valider.',
      );
    }
    return this.get(current, id);
  }

  async abandon(
    current: AuthenticatedUser,
    id: string,
  ): Promise<InventoryDetailDto> {
    this.assertEdited(await this.repository.abandon(current.boutiqueId, id));
    return this.get(current, id);
  }

  private assertEdited(outcome: EditOutcome): void {
    if (outcome.kind === 'notFound') {
      throw new NotFoundException('Inventaire ou ligne introuvable.');
    }
    if (outcome.kind === 'closed') {
      throw closed();
    }
  }
}
