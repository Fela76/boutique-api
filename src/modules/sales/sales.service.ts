import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPermission } from '../../common/access/permission-catalog';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { CreateSaleDto, SaleDto, SaleLineInputDto } from './dto/sale.dto';
import { issues, type SaleIssue } from './offline-issues';
import { checkPaymentMethods } from './sale-payment-check';
import { baseQuantity, lineLabel, SalePlanError } from './sale-plan';
import {
  indicativePrice,
  isBelowMinimum,
  maxDiscountKeepingFloors,
  minimumPrice,
  type Tarif,
} from './sale-price';
import {
  computeSaleTotals,
  isDiscountAllowed,
  lineTotal,
  SaleTotalsError,
  type SaleTotals,
} from './sale-totals';
import {
  allocateRepayments,
  type SaleRepayments,
} from './repayment-allocation';
import { saleWithRepayments, toDto } from './sale-repayments';
import {
  SALES_REPOSITORY,
  type ISalesRepository,
  type NewSaleLine,
  type SaleRow,
  type SellableProduct,
} from './repositories/sales-repository.interface';

const nullable = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

function priced<
  T extends {
    prixVente: bigint | null;
    prixMin: bigint | null;
    prixGros: bigint | null;
    prixMinGros: bigint | null;
  },
>(
  row: T,
): Omit<T, 'prixVente' | 'prixMin' | 'prixGros' | 'prixMinGros'> & {
  prixVente: number | null;
  prixMin: number | null;
  prixGros: number | null;
  prixMinGros: number | null;
} {
  return {
    ...row,
    prixVente: nullable(row.prixVente),
    prixMin: nullable(row.prixMin),
    prixGros: nullable(row.prixGros),
    prixMinGros: nullable(row.prixMinGros),
  };
}

interface PlannedLine extends NewSaleLine {
  unitPrice: number;
  /** Prix minimum d'une unité saisie, au moment où la vente est enregistrée. */
  minimum: number | null;
}

/**
 * Le service de vente (RG-04 à RG-12, RG-21). Il est appelé par `POST /sales` et le
 * sera par la synchronisation : une seule implémentation. Le prix se négocie à la vente,
 * sans descendre sous le minimum pour un vendeur (RG-26) ; la quantité qui sort du stock
 * est en unité de base.
 */
@Injectable()
export class SalesService {
  constructor(
    @Inject(SALES_REPOSITORY) private readonly repository: ISalesRepository,
  ) {}

  async get(current: AuthenticatedUser, id: string): Promise<SaleDto> {
    return this.withRepayments(
      current.boutiqueId,
      this.readable(
        current,
        await this.repository.findById(id, current.boutiqueId),
      ),
    );
  }

  /** Remboursements du client répartis sur ses ventes à crédit (voir `repayment-allocation`). */
  async repaymentsOf(
    boutiqueId: string,
    customerId: string,
  ): Promise<Map<string, SaleRepayments>> {
    const credit = await this.repository.customerCredit(boutiqueId, customerId);
    return allocateRepayments(credit.sales, credit.payments);
  }

  private async withRepayments(
    boutiqueId: string,
    sale: SaleDto,
  ): Promise<SaleDto> {
    if (sale.client === null || sale.resteDu === 0) return sale;
    const mine = (await this.repaymentsOf(boutiqueId, sale.client.id)).get(
      sale.id,
    );
    return mine === undefined ? sale : saleWithRepayments(sale, mine);
  }

  /** Ouvre une vente depuis le numéro de son reçu (QR code). */
  async getByNumero(
    current: AuthenticatedUser,
    numero: string,
  ): Promise<SaleDto> {
    return this.withRepayments(
      current.boutiqueId,
      this.readable(
        current,
        await this.repository.findByNumero(numero, current.boutiqueId),
      ),
    );
  }

  private readable(current: AuthenticatedUser, row: SaleRow | null): SaleDto {
    if (row === null) {
      throw new NotFoundException('Vente introuvable.');
    }
    // Un vendeur ne voit que ses ventes ; l'admin les voit toutes.
    if (
      row.userId !== current.userId &&
      !hasPermission(current.role, 'sales.read-all')
    ) {
      throw new ForbiddenException('Cette vente n’est pas la vôtre.');
    }
    return toDto(row);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateSaleDto,
    now: Date = new Date(),
    /** Vente déjà encaissée sur un appareil : gardée telle quelle, les écarts sont signalés (SYN-07). */
    { offline = false }: { offline?: boolean } = {},
  ): Promise<SaleDto> {
    const id = dto.id ?? randomUUID();
    // Rejouer la même vente la renvoie telle quelle : jamais de doublon.
    const existing = await this.repository.findById(id, current.boutiqueId);
    if (existing !== null) {
      return toDto(existing);
    }

    const found: SaleIssue[] | null = offline ? [] : null;
    const planned = await this.planLines(current, dto.lignes, found);
    const totals = await this.computeTotals(current, dto, planned, found);
    const customerId = await this.checkCustomer(
      current,
      dto.customerId,
      totals,
      found,
    );
    if ((dto.paiements ?? []).length > 0) {
      checkPaymentMethods(
        dto.paiements ?? [],
        await this.repository.acceptedPayments(current.boutiqueId),
        found,
      );
    }

    await this.repository.create(current.boutiqueId, {
      id,
      anomalies: found ?? [],
      numero: dto.numero ?? null,
      customerId,
      sousTotal: BigInt(totals.sousTotal),
      remise: BigInt(dto.remise ?? 0),
      total: BigInt(totals.total),
      montantRegle: BigInt(totals.montantRegle),
      monnaieRendue: BigInt(totals.monnaieRendue),
      resteDu: BigInt(totals.resteDu),
      lignes: planned.map(
        ({ unitPrice: _price, minimum: _minimum, ...line }) => line,
      ),
      paiements: (dto.paiements ?? []).map((payment) => ({
        moyen: payment.moyen,
        montant: BigInt(payment.montant),
        reference: payment.reference?.trim() || null,
      })),
      userId: current.userId,
      deviceId: current.deviceId,
      occurredAt: dto.occurredAt === undefined ? now : new Date(dto.occurredAt),
    });
    return this.get(current, id);
  }

  /** Chaque ligne : produit actif, conditionnement actif, quantité permise, prix négocié permis. */
  private async planLines(
    current: AuthenticatedUser,
    inputs: SaleLineInputDto[],
    found: SaleIssue[] | null,
  ): Promise<PlannedLine[]> {
    const products = await this.repository.findProducts(current.boutiqueId, [
      ...new Set(inputs.map((line) => line.productId)),
    ]);
    const byId = new Map(products.map((product) => [product.id, product]));
    return inputs.map((input) =>
      this.planOne(current, input, byId.get(input.productId), found),
    );
  }

  private planOne(
    current: AuthenticatedUser,
    input: SaleLineInputDto,
    product: SellableProduct | undefined,
    found: SaleIssue[] | null,
  ): PlannedLine {
    if (product === undefined || (!product.actif && found === null)) {
      throw new BadRequestException('Produit introuvable ou désactivé.');
    }
    if (!product.actif) {
      found?.push(issues.productDisabled(product.nom));
    }
    const packaging = this.resolvePackaging(input, product, found);
    this.assertQuantityAllowed(
      input.quantiteSaisie,
      product,
      packaging !== null,
    );
    try {
      const tarif = input.tarif ?? 'DETAIL';
      const listed = indicativePrice(
        priced(product),
        packaging === null ? null : priced(packaging),
        tarif,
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
      this.assertPriceAllowed(current, product, price, minimum, found, tarif);
      return {
        prixIndicatif: listed === null ? null : BigInt(listed),
        tarif,
        minimum,
        productId: product.id,
        packagingId: packaging?.id ?? null,
        nomProduit: product.nom,
        libelle: lineLabel(product.unit.nom, packaging),
        quantiteSaisie: input.quantiteSaisie,
        quantite: baseQuantity(input.quantiteSaisie, packaging),
        prixUnitaireSaisi: BigInt(price),
        totalLigne: BigInt(
          lineTotal({ quantite: input.quantiteSaisie, prixUnitaire: price }),
        ),
        unitPrice: price,
      };
    } catch (error) {
      if (error instanceof SalePlanError || error instanceof SaleTotalsError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  /** Un vendeur ne vend pas sous le prix minimum ; une vente déjà encaissée est gardée et signalée. */
  private assertPriceAllowed(
    current: AuthenticatedUser,
    product: SellableProduct,
    price: number,
    minimum: number | null,
    found: SaleIssue[] | null,
    tarif: Tarif,
  ): void {
    if (current.role === 'ADMIN' || minimum === null) return;
    if (!isBelowMinimum(price, minimum)) return;
    if (found !== null) {
      found.push(issues.belowMinimum(product.nom, price, minimum, tarif));
      return;
    }
    throw new AppException({
      code: ErrorCode.PRICE_BELOW_MIN,
      status: HttpStatus.FORBIDDEN,
      message: `« ${product.nom} » ne peut pas être vendu à ce prix : il est sous le prix minimum${tarif === 'GROS' ? ' de gros' : ''}.`,
      details: { productId: product.id, prixMin: minimum, tarif },
    });
  }

  /** Le conditionnement demandé, qui doit être actif et être celui de ce produit ; `null` : l'unité de base. */
  private resolvePackaging(
    input: SaleLineInputDto,
    product: SellableProduct,
    found: SaleIssue[] | null,
  ): SellableProduct['packagings'][number] | null {
    if (input.packagingId === undefined || input.packagingId === null) {
      return null;
    }
    const packaging = product.packagings.find(
      (p) => p.id === input.packagingId && (p.actif || found !== null),
    );
    if (packaging === undefined) {
      throw new BadRequestException(
        'Conditionnement introuvable pour ce produit.',
      );
    }
    if (!packaging.actif) {
      found?.push(issues.packagingDisabled(product.nom, packaging.nom));
    }
    return packaging;
  }

  /** Un conditionnement se vend en entiers ; l'unité de base, selon que l'unité se divise (RG-17). */
  private assertQuantityAllowed(
    quantity: number,
    product: SellableProduct,
    inPackaging: boolean,
  ): void {
    if (Number.isInteger(quantity) || (!inPackaging && product.unit.decimale)) {
      return;
    }
    throw new AppException({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `L'unité « ${product.unit.nom} » se compte en entiers : ${quantity} n'est pas permis.`,
      details: { unit: product.unit.nom },
    });
  }

  /** Totaux, monnaie et reste dû ; la remise du vendeur est plafonnée, celle de l'admin non (RG-04). */
  private async computeTotals(
    current: AuthenticatedUser,
    dto: CreateSaleDto,
    lines: readonly PlannedLine[],
    found: SaleIssue[] | null,
  ): Promise<SaleTotals> {
    const remise = dto.remise ?? 0;
    let totals: SaleTotals;
    try {
      totals = computeSaleTotals({
        lignes: lines.map((line) => ({
          quantite: line.quantiteSaisie,
          prixUnitaire: line.unitPrice,
        })),
        remise,
        paiements: dto.paiements ?? [],
        ...(dto.especesDonnees !== undefined
          ? { especesDonnees: dto.especesDonnees }
          : {}),
      });
    } catch (error) {
      if (error instanceof SaleTotalsError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
    if (current.role !== 'ADMIN' && remise > 0) {
      this.assertDiscountKeepsMinimums(remise, totals.sousTotal, lines, found);
      const ceiling = await this.repository.discountCeiling(current.boutiqueId);
      if (!isDiscountAllowed(remise, totals.sousTotal, ceiling)) {
        if (found !== null) {
          found.push(issues.discount(remise, ceiling));
          return totals;
        }
        throw new AppException({
          code: ErrorCode.DISCOUNT_ABOVE_LIMIT,
          status: HttpStatus.FORBIDDEN,
          message: `La remise dépasse le plafond de ${String(ceiling)} % fixé par l'administrateur.`,
          details: { plafondPct: ceiling },
        });
      }
    }
    return totals;
  }

  /** La remise d'un vendeur ne fait passer aucun article sous son prix minimum (RG-26). */
  private assertDiscountKeepsMinimums(
    remise: number,
    sousTotal: number,
    lines: readonly PlannedLine[],
    found: SaleIssue[] | null,
  ): void {
    // Une ligne déjà sous son minimum est signalée pour elle-même.
    const max = maxDiscountKeepingFloors(
      sousTotal,
      lines.map((line) => ({
        prixUnitaire: line.unitPrice,
        plancher: line.minimum,
      })),
    );
    if (remise <= max) return;
    if (found !== null) {
      found.push(issues.discountBelowMinimum(remise));
      return;
    }
    throw new AppException({
      code: ErrorCode.DISCOUNT_BELOW_MIN,
      status: HttpStatus.FORBIDDEN,
      message: 'Cette remise ferait passer un article sous son prix minimum.',
      details: { remiseMax: max },
    });
  }

  /** À crédit, un client est obligatoire (RG-08) ; un client donné doit exister et être actif. */
  private async checkCustomer(
    current: AuthenticatedUser,
    customerId: string | undefined,
    totals: SaleTotals,
    found: SaleIssue[] | null,
  ): Promise<string | null> {
    if (customerId === undefined) {
      if (totals.estACredit) {
        throw new UnprocessableEntityException(
          'Une vente à crédit a besoin d’un client : le reste dû s’ajoute à sa dette.',
        );
      }
      return null;
    }
    const customer = await this.repository.findCustomer(
      customerId,
      current.boutiqueId,
    );
    if (customer === null || (!customer.actif && found === null)) {
      throw new BadRequestException('Client introuvable ou désactivé.');
    }
    if (!customer.actif) {
      found?.push(issues.customerDisabled());
    }
    return customer.id;
  }
}
