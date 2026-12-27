import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Unit } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CreateUnitDto,
  UnitResponseDto,
  UpdateUnitDto,
} from './dto/unit.dto';
import {
  UNITS_REPOSITORY,
  type IUnitsRepository,
  type UnitChanges,
} from './repositories/units-repository.interface';
import { normalizeName } from '../../common/text/normalize-name';
import { toBaseCode, uniqueCode } from './unit-code';

@Injectable()
export class UnitsService {
  constructor(
    @Inject(UNITS_REPOSITORY) private readonly repository: IUnitsRepository,
  ) {}

  async list(current: AuthenticatedUser): Promise<UnitResponseDto[]> {
    const units = await this.repository.list(current.boutiqueId);
    return units.map(toResponse);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateUnitDto,
  ): Promise<UnitResponseDto> {
    const nom = dto.nom.trim();
    const base = toBaseCode(nom);
    if (base === '') {
      throw nameWithoutLetters();
    }
    const units = await this.repository.list(current.boutiqueId);
    // Rejeu d'une création faite sur l'appareil : la même unité.
    const known = units.find((unit) => unit.id === dto.id);
    if (known !== undefined) return toResponse(known);
    assertNameFree(units, nom);
    const code = uniqueCode(base, new Set(units.map((unit) => unit.code)));
    const unit = await this.repository.create(current.boutiqueId, {
      ...(dto.id !== undefined ? { id: dto.id } : {}),
      code,
      nom,
      decimale: dto.decimale,
      ordre: nextOrder(units),
    });
    return toResponse(unit);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateUnitDto,
  ): Promise<UnitResponseDto> {
    const units = await this.repository.list(current.boutiqueId);
    if (!units.some((unit) => unit.id === id)) {
      throw new NotFoundException('Unité introuvable.');
    }
    const nom = dto.nom?.trim();
    if (nom !== undefined) {
      if (toBaseCode(nom) === '') {
        throw nameWithoutLetters();
      }
      assertNameFree(units, nom, id);
    }
    const changes: UnitChanges = {
      ...(nom !== undefined ? { nom } : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    };
    const unit = await this.repository.update(id, current.boutiqueId, changes);
    if (unit === null) {
      throw new NotFoundException('Unité introuvable.');
    }
    return toResponse(unit);
  }
}

function nameWithoutLetters(): BadRequestException {
  return new BadRequestException(
    'Le nom doit contenir au moins une lettre ou un chiffre.',
  );
}

/** Deux unités ne portent jamais le même nom, à la casse et aux accents près. */
function assertNameFree(
  units: readonly Unit[],
  nom: string,
  ignoreId?: string,
): void {
  const wanted = normalizeName(nom);
  const clash = units.find(
    (unit) => unit.id !== ignoreId && normalizeName(unit.nom) === wanted,
  );
  if (clash !== undefined) {
    throw new AppException({
      code: ErrorCode.NAME_ALREADY_USED,
      status: HttpStatus.CONFLICT,
      message: `Une unité « ${clash.nom} » existe déjà.`,
    });
  }
}

/**
 * Une boutique dont les unités ont un ordre (profil ELECTRONIQUE, ADR 0013) met la nouvelle à la
 * suite ; sans ordre (profil GENERAL) elle reste à 0 et le tri par nom d’avant continue.
 */
function nextOrder(units: readonly Unit[]): number {
  const highest = Math.max(0, ...units.map((unit) => unit.ordre));
  return highest > 0 ? highest + 1 : 0;
}

function toResponse(unit: Unit): UnitResponseDto {
  return {
    id: unit.id,
    code: unit.code,
    nom: unit.nom,
    decimale: unit.decimale,
    actif: unit.actif,
    ordre: unit.ordre,
  };
}
