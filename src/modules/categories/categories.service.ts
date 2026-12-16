import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { normalizeName } from '../../common/text/normalize-name';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  CategoryResponseDto,
  CreateCategoryDto,
  UpdateCategoryDto,
} from './dto/category.dto';
import {
  CATEGORIES_REPOSITORY,
  type CategoryChanges,
  type CategoryRow,
  type ICategoriesRepository,
} from './repositories/categories-repository.interface';

/**
 * CAT-01 : créer, renommer, désactiver. Une seule liste, sans sous-catégories.
 * Rien ne s'efface : une catégorie qui contient des produits se désactive, ses
 * produits la gardent.
 */
@Injectable()
export class CategoriesService {
  constructor(
    @Inject(CATEGORIES_REPOSITORY)
    private readonly repository: ICategoriesRepository,
  ) {}

  list(current: AuthenticatedUser): Promise<CategoryResponseDto[]> {
    return this.repository.list(current.boutiqueId);
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateCategoryDto,
  ): Promise<CategoryResponseDto> {
    const nom = dto.nom.trim();
    assertNotBlank(nom);
    const categories = await this.repository.list(current.boutiqueId);
    // Rejeu d'une création faite sur l'appareil : la même catégorie.
    const known = categories.find((category) => category.id === dto.id);
    if (known !== undefined) return known;
    assertNameFree(categories, nom);
    return dto.id === undefined
      ? this.repository.create(current.boutiqueId, nom)
      : this.repository.create(current.boutiqueId, nom, dto.id);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    const categories = await this.repository.list(current.boutiqueId);
    if (!categories.some((category) => category.id === id)) {
      throw new NotFoundException('Catégorie introuvable.');
    }
    const nom = dto.nom?.trim();
    if (nom !== undefined) {
      assertNotBlank(nom);
      assertNameFree(categories, nom, id);
    }
    const changes: CategoryChanges = {
      ...(nom !== undefined ? { nom } : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    };
    const updated = await this.repository.update(
      id,
      current.boutiqueId,
      changes,
    );
    if (updated === null) {
      throw new NotFoundException('Catégorie introuvable.');
    }
    return updated;
  }
}

function assertNotBlank(nom: string): void {
  if (nom === '') {
    throw new BadRequestException('Indiquez un nom.');
  }
}

/** Deux catégories ne portent jamais le même nom, à la casse et aux accents près. */
function assertNameFree(
  categories: readonly CategoryRow[],
  nom: string,
  ignoreId?: string,
): void {
  const wanted = normalizeName(nom);
  const clash = categories.find(
    (category) =>
      category.id !== ignoreId && normalizeName(category.nom) === wanted,
  );
  if (clash !== undefined) {
    throw new AppException({
      code: ErrorCode.NAME_ALREADY_USED,
      status: HttpStatus.CONFLICT,
      message: `Une catégorie « ${clash.nom} » existe déjà.`,
    });
  }
}
