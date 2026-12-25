import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CreatePurchaseDto,
  ListPurchasesQueryDto,
  UpdatePurchaseDto,
  PurchaseDetailDto,
  PurchaseLineInputDto,
  PurchaseSummaryDto,
} from './dto/purchase.dto';
import {
  paymentStatus,
  planLine,
  PurchaseRuleError,
  remainingToPay,
} from './purchase-plan';
import {
  PURCHASES_REPOSITORY,
  type IPurchasesRepository,
  type NewPurchaseLine,
  type PurchasableProduct,
  type PurchaseDetailRow,
  type PurchaseRow,
} from './repositories/purchases-repository.interface';

function toSummary(row: PurchaseRow): PurchaseSummaryDto {
  const total = Number(row.totalMarchandise);
  const paye = Number(row.paye);
  return {
    id: row.id,
    numero: row.numero,
    date: row.date,
    fournisseur: row.supplier,
    fournisseurLibre: row.fournisseurLibre,
    origine: row.origine ?? null,
    totalMarchandise: total,
    paye,
    resteDu: remainingToPay(total, paye),
    statutPaiement: paymentStatus(total, paye),
    statutReception: row.statutReception,
    produits: row.produits,
    createdAt: row.createdAt.toISOString(),
  };
}

function toDetail(row: PurchaseDetailRow): PurchaseDetailDto {
  return {
    ...toSummary(row),
    notes: row.notes,
    creePar: row.creePar,
    lignes: row.lignes.map((line) => ({
      ...line,
      coutTotal: Number(line.coutTotal),
      coutUnitaire: Number(line.coutUnitaire),
    })),
    paiements: row.paiements.map((payment) => ({
      id: payment.id,
      montant: Number(payment.montant),
      moyen: payment.moyen,
      occurredAt: payment.occurredAt.toISOString(),
    })),
    receptions: row.receptions.map((reception) => ({
      id: reception.id,
      date: reception.date,
      frais: Number(reception.frais),
      lignes: reception.lignes.map((line) => ({
        ...line,
        coutRevientUnitaire: Number(line.coutRevientUnitaire),
      })),
    })),
  };
}

const today = (now: Date): string => now.toISOString().slice(0, 10);

/**
 * Achats (ACH-01, ACH-02, ACH-05) : ce qu'on commande, à qui, et ce qu'on a déjà payé.
 * Le stock n'augmente qu'à la réception (RG-14, S-08) : plus tard, ou tout de suite
 * quand la marchandise est déjà là (`reception`).
 * Le fournisseur est facultatif (RG-23) : fiche, nom libre, ou rien.
 */
@Injectable()
export class PurchasesService {
  constructor(
    @Inject(PURCHASES_REPOSITORY)
    private readonly repository: IPurchasesRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListPurchasesQueryDto,
  ): Promise<PaginatedResult<PurchaseSummaryDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.supplierId !== undefined
        ? { supplierId: query.supplierId }
        : {}),
      ...(query.statutPaiement !== undefined
        ? { statutPaiement: query.statutPaiement }
        : {}),
      ...(query.statutReception !== undefined
        ? { statutReception: query.statutReception }
        : {}),
      ...(query.from !== undefined ? { from: query.from } : {}),
      ...(query.to !== undefined ? { to: query.to } : {}),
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
  ): Promise<PurchaseDetailDto> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Achat introuvable.');
    }
    return toDetail(row);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreatePurchaseDto,
    now: Date = new Date(),
    origine?: string,
  ): Promise<PurchaseDetailDto> {
    if (dto.id !== undefined) {
      // Déjà créé par un envoi précédent du même achat : on rend ce qui existe.
      const known = await this.repository.findById(dto.id, current.boutiqueId);
      if (known !== null) return toDetail(known);
    }
    const supplierId = await this.checkSupplier(current, dto.supplierId);
    const lignes = await this.planLines(current, dto.lignes);
    const total = lignes.reduce((sum, line) => sum + line.coutTotal, 0n);
    const paiement = this.checkPayment(dto, total);

    const { id } = await this.repository.create(current.boutiqueId, {
      ...(dto.id !== undefined ? { id: dto.id } : {}),
      date: dto.date ?? today(now),
      supplierId,
      fournisseurLibre:
        supplierId === null ? dto.fournisseurLibre?.trim() || null : null,
      notes: dto.notes?.trim() || null,
      ...(origine !== undefined ? { origine } : {}),
      totalMarchandise: total,
      lignes,
      paiement,
      reception:
        dto.reception === undefined
          ? null
          : { frais: dto.reception.frais ?? 0 },
      userId: current.userId,
      deviceId: current.deviceId,
      now,
    });
    return this.get(current, id);
  }

  /** Corrige un achat tant que rien n'est reçu : lignes, fournisseur, date, notes (ACH-06). */
  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdatePurchaseDto,
  ): Promise<PurchaseDetailDto> {
    const known = await this.repository.findById(id, current.boutiqueId);
    if (known === null) {
      throw new NotFoundException('Achat introuvable.');
    }
    if (known.receptions.length > 0) {
      throw this.notEditable(
        'Cet achat est déjà (en partie) reçu : il ne se modifie plus. Annulez la réception ou faites une correction de stock.',
      );
    }
    const supplierId = await this.checkSupplier(current, dto.supplierId);
    const lignes = await this.planLines(current, dto.lignes);
    const total = lignes.reduce((sum, line) => sum + line.coutTotal, 0n);
    const paid = known.paiements.reduce(
      (sum, payment) => sum + payment.montant,
      0n,
    );
    if (total < paid) {
      throw this.notEditable(
        `Le nouveau total (${String(total)} GNF) est sous ce qui est déjà payé (${String(paid)} GNF).`,
      );
    }
    await this.repository.replace(current.boutiqueId, id, {
      date: dto.date ?? null,
      supplierId,
      fournisseurLibre:
        supplierId === null ? dto.fournisseurLibre?.trim() || null : null,
      notes: dto.notes?.trim() || null,
      totalMarchandise: total,
      lignes,
      userId: current.userId,
      deviceId: current.deviceId,
    });
    return this.get(current, id);
  }

  private notEditable(message: string): AppException {
    return new AppException({
      code: ErrorCode.PURCHASE_NOT_EDITABLE,
      status: HttpStatus.CONFLICT,
      message,
    });
  }

  private async checkSupplier(
    current: AuthenticatedUser,
    supplierId: string | undefined,
  ): Promise<string | null> {
    if (supplierId === undefined) {
      return null;
    }
    const supplier = await this.repository.findSupplier(
      supplierId,
      current.boutiqueId,
    );
    if (supplier === null || !supplier.actif) {
      throw new BadRequestException('Fournisseur introuvable ou désactivé.');
    }
    return supplier.id;
  }

  private async planLines(
    current: AuthenticatedUser,
    inputs: PurchaseLineInputDto[],
  ): Promise<NewPurchaseLine[]> {
    const products = await this.repository.findProducts(current.boutiqueId, [
      ...new Set(inputs.map((line) => line.productId)),
    ]);
    const byId = new Map(products.map((product) => [product.id, product]));
    return inputs.map((input) =>
      this.planOne(input, byId.get(input.productId)),
    );
  }

  private planOne(
    input: PurchaseLineInputDto,
    product: PurchasableProduct | undefined,
  ): NewPurchaseLine {
    if (product === undefined || !product.actif) {
      throw new BadRequestException('Produit introuvable ou désactivé.');
    }
    const packaging =
      input.packagingId === undefined || input.packagingId === null
        ? null
        : product.packagings.find((p) => p.id === input.packagingId && p.actif);
    if (packaging === undefined) {
      throw new BadRequestException(
        `Conditionnement introuvable pour « ${product.unit.nom} ».`,
      );
    }
    const perPackaging = packaging?.quantiteBase ?? 1;
    this.checkDecimals(input, product, packaging !== null);
    try {
      const plan = planLine(
        input.nbConditionnements,
        input.coutConditionnement,
        perPackaging,
      );
      return {
        ...(input.id !== undefined ? { id: input.id } : {}),
        productId: product.id,
        packagingId: packaging?.id ?? null,
        nbConditionnements: input.nbConditionnements,
        quantiteBaseParCond: perPackaging,
        quantite: plan.quantite,
        coutTotal: BigInt(plan.coutTotal),
        coutUnitaire: BigInt(plan.coutUnitaire),
        datePeremption: input.datePeremption ?? null,
      };
    } catch (error) {
      if (error instanceof PurchaseRuleError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  /** Un conditionnement se compte en entiers ; l'unité de base, selon que l'unité se divise ou non. */
  private checkDecimals(
    input: PurchaseLineInputDto,
    product: PurchasableProduct,
    inPackaging: boolean,
  ): void {
    const whole = Number.isInteger(input.nbConditionnements);
    if (!whole && (inPackaging || !product.unit.decimale)) {
      throw new AppException({
        code: ErrorCode.DECIMAL_NOT_ALLOWED,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: inPackaging
          ? 'Un conditionnement se compte en entiers.'
          : `L'unité « ${product.unit.nom} » se compte en entiers : ${input.nbConditionnements} n'est pas permis.`,
        details: { unit: product.unit.nom },
      });
    }
  }

  /** Le paiement initial ne dépasse jamais le total (ACH-02). */
  private checkPayment(
    dto: CreatePurchaseDto,
    total: bigint,
  ): {
    montant: bigint;
    moyen: 'ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO';
  } | null {
    if (dto.paiement === undefined) {
      return null;
    }
    const montant = BigInt(dto.paiement.montant);
    if (montant > total) {
      throw new AppException({
        code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: `Le total de l'achat est ${String(total)} GNF, pas ${String(montant)} GNF.`,
        details: { resteDu: Number(total) },
      });
    }
    return { montant, moyen: dto.paiement.moyen };
  }
}
