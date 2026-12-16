import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  SupplierDto,
  SuppliersSummaryDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';
import {
  SUPPLIERS_REPOSITORY,
  type ISuppliersRepository,
  type SupplierChanges,
  type SupplierRow,
} from './repositories/suppliers-repository.interface';

function toDto(row: SupplierRow): SupplierDto {
  return {
    id: row.id,
    nom: row.nom,
    contact: row.contact,
    telephone: row.telephone,
    quartier: row.quartier,
    adresse: row.adresse,
    email: row.email,
    actif: row.actif,
    dette: Number(row.dette),
    achats: row.achats,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Un texte facultatif nettoyé : vide devient « pas de valeur ». */
const clean = (text: string | null | undefined): string | null => {
  const value = text?.trim();
  return value === undefined || value === '' ? null : value;
};

/**
 * Fournisseurs (FRN-01, FRN-02). La fiche se crée, se modifie, se désactive : elle
 * ne s'efface jamais, ses achats et sa dette restent. Le fournisseur est facultatif
 * partout ailleurs (RG-23).
 */
@Injectable()
export class SuppliersService {
  constructor(
    @Inject(SUPPLIERS_REPOSITORY)
    private readonly repository: ISuppliersRepository,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListSuppliersQueryDto,
  ): Promise<PaginatedResult<SupplierDto>> {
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
      items: items.map(toDto),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async summary(current: AuthenticatedUser): Promise<SuppliersSummaryDto> {
    const summary = await this.repository.summary(current.boutiqueId);
    return {
      totalDette: Number(summary.totalDette),
      avecDette: summary.avecDette,
    };
  }

  async get(current: AuthenticatedUser, id: string): Promise<SupplierDto> {
    const row = await this.repository.findById(id, current.boutiqueId);
    if (row === null) {
      throw new NotFoundException('Fournisseur introuvable.');
    }
    return toDto(row);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateSupplierDto,
  ): Promise<SupplierDto> {
    if (dto.id !== undefined) {
      // Rejeu d'une création faite sur l'appareil : la même fiche.
      const known = await this.repository.findById(dto.id, current.boutiqueId);
      if (known !== null) return toDto(known);
    }
    const row = await this.repository.create(current.boutiqueId, {
      ...(dto.id !== undefined ? { id: dto.id } : {}),
      nom: dto.nom.trim(),
      contact: clean(dto.contact),
      telephone: clean(dto.telephone),
      quartier: clean(dto.quartier),
      adresse: clean(dto.adresse),
      email: clean(dto.email),
    });
    return toDto(row);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateSupplierDto,
  ): Promise<SupplierDto> {
    const changes: SupplierChanges = {
      ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
      ...(dto.contact !== undefined ? { contact: clean(dto.contact) } : {}),
      ...(dto.telephone !== undefined
        ? { telephone: clean(dto.telephone) }
        : {}),
      ...(dto.quartier !== undefined ? { quartier: clean(dto.quartier) } : {}),
      ...(dto.adresse !== undefined ? { adresse: clean(dto.adresse) } : {}),
      ...(dto.email !== undefined ? { email: clean(dto.email) } : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    };
    const row = await this.repository.update(id, current.boutiqueId, changes);
    if (row === null) {
      throw new NotFoundException('Fournisseur introuvable.');
    }
    return toDto(row);
  }
}
