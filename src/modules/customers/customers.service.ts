import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CreateCustomerDto,
  CreateCustomerPaymentDto,
  CustomerDetailDto,
  CustomerDto,
  CustomerPaymentResultDto,
  CustomersSummaryDto,
  ListCustomersQueryDto,
  UpdateCustomerDto,
} from './dto/customer.dto';
import {
  CUSTOMERS_REPOSITORY,
  type CustomerChanges,
  type CustomerRow,
  type ICustomersRepository,
} from './repositories/customers-repository.interface';

function toDto(
  row: CustomerRow,
  doublon: { id: string; nom: string } | null = null,
): CustomerDto {
  return {
    id: row.id,
    nom: row.nom,
    telephone: row.telephone,
    quartier: row.quartier,
    adresse: row.adresse,
    observations: row.observations,
    actif: row.actif,
    dette: Number(row.dette),
    ventes: row.ventes,
    createdAt: row.createdAt.toISOString(),
    doublon,
  };
}

/** Un texte facultatif nettoyé : vide devient « pas de valeur ». */
const clean = (text: string | null | undefined): string | null => {
  const value = text?.trim();
  return value === undefined || value === '' ? null : value;
};

/**
 * Clients et dettes (CLI-01 à CLI-04). Un client se crée (aussi par le vendeur,
 * aussi hors ligne), se modifie, se désactive : il ne s'efface jamais. Sa dette est
 * calculée : restes dus de ses ventes validées moins ses remboursements (RG-19).
 */
@Injectable()
export class CustomersService {
  constructor(
    @Inject(CUSTOMERS_REPOSITORY)
    private readonly repository: ICustomersRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListCustomersQueryDto,
  ): Promise<PaginatedResult<CustomerDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      ...(query.actif !== undefined ? { actif: query.actif } : {}),
      ...(query.avecDette === true ? { avecDette: true } : {}),
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      skip: query.skip,
      take: query.limit,
    });
    return new PaginatedResult({
      items: items.map((row) => toDto(row)),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async summary(current: AuthenticatedUser): Promise<CustomersSummaryDto> {
    const summary = await this.repository.summary(current.boutiqueId);
    return {
      totalDette: Number(summary.totalDette),
      avecDette: summary.avecDette,
    };
  }

  async get(
    current: AuthenticatedUser,
    id: string,
  ): Promise<CustomerDetailDto> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Client introuvable.');
    }
    const history = await this.repository.history(id, current.boutiqueId);
    return {
      ...toDto(row),
      ventesRecentes: history.ventes.map((sale) => ({
        id: sale.id,
        numero: sale.numero,
        statut: sale.statut,
        total: Number(sale.total),
        resteDu: Number(sale.resteDu),
        occurredAt: sale.occurredAt.toISOString(),
      })),
      paiements: history.paiements.map((payment) => ({
        id: payment.id,
        montant: Number(payment.montant),
        moyen: payment.moyen,
        reference: payment.reference,
        occurredAt: payment.occurredAt.toISOString(),
      })),
    };
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateCustomerDto,
  ): Promise<CustomerDto> {
    const telephone = clean(dto.telephone);
    const id = dto.id ?? randomUUID();
    const known = await this.repository.findById(id, current.boutiqueId);
    if (known !== null) {
      // Rejeu d'une création hors ligne : le même client, sans doublon ni signalement.
      return toDto(known);
    }
    const doublon =
      telephone === null
        ? null
        : await this.repository.findByPhone(current.boutiqueId, telephone);
    const row = await this.repository.create(current.boutiqueId, {
      id,
      nom: dto.nom.trim(),
      telephone,
      quartier: clean(dto.quartier),
      adresse: clean(dto.adresse),
      observations: clean(dto.observations),
    });
    return toDto(row, doublon);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateCustomerDto,
  ): Promise<CustomerDto> {
    const changes: CustomerChanges = {
      ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
      ...(dto.telephone !== undefined
        ? { telephone: clean(dto.telephone) }
        : {}),
      ...(dto.quartier !== undefined ? { quartier: clean(dto.quartier) } : {}),
      ...(dto.adresse !== undefined ? { adresse: clean(dto.adresse) } : {}),
      ...(dto.observations !== undefined
        ? { observations: clean(dto.observations) }
        : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    };
    const row = await this.repository.update(id, current.boutiqueId, changes);
    if (row === null) {
      throw new NotFoundException('Client introuvable.');
    }
    return toDto(row);
  }

  /** Remboursement d'une dette (CLI-03) : jamais au-dessus de ce que le client doit (RG-19). */
  async pay(
    current: AuthenticatedUser,
    customerId: string,
    dto: CreateCustomerPaymentDto,
    now: Date = new Date(),
    options: { allowExceed?: boolean } = {},
  ): Promise<CustomerPaymentResultDto> {
    const id = dto.id ?? randomUUID();
    const occurredAt =
      dto.occurredAt === undefined ? now : new Date(dto.occurredAt);
    const outcome = await this.repository.pay(current.boutiqueId, customerId, {
      id,
      montant: BigInt(dto.montant),
      moyen: dto.moyen,
      reference: clean(dto.reference),
      userId: current.userId,
      deviceId: current.deviceId,
      occurredAt,
      ...(options.allowExceed === true ? { allowExceed: true } : {}),
    });
    if (outcome.kind === 'notFound') {
      throw new NotFoundException('Client introuvable.');
    }
    if (outcome.kind === 'exceeds') {
      throw new AppException({
        code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: `Ce remboursement dépasse la dette : il reste ${String(outcome.resteDu)} GNF.`,
        details: { resteDu: Number(outcome.resteDu) },
      });
    }
    const client = await this.repository.findById(
      customerId,
      current.boutiqueId,
    );
    if (client === null) {
      throw new NotFoundException('Client introuvable.');
    }
    return {
      client: toDto(client),
      paiement: {
        id,
        montant: dto.montant,
        moyen: dto.moyen,
        reference: clean(dto.reference),
        occurredAt: occurredAt.toISOString(),
      },
    };
  }
}
