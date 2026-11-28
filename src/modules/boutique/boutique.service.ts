import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Boutique } from '@prisma/client';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  BoutiqueResponseDto,
  UpdateBoutiqueDto,
} from './dto/boutique.dto';
import {
  BOUTIQUE_REPOSITORY,
  type BoutiqueChanges,
  type IBoutiqueRepository,
} from './repositories/boutique-repository.interface';

@Injectable()
export class BoutiqueService {
  constructor(
    @Inject(BOUTIQUE_REPOSITORY)
    private readonly repository: IBoutiqueRepository,
  ) {}

  async get(current: AuthenticatedUser): Promise<BoutiqueResponseDto> {
    const boutique = await this.repository.findById(current.boutiqueId);
    if (boutique === null) {
      throw new NotFoundException('Boutique introuvable.');
    }
    return toResponse(boutique);
  }

  async update(
    current: AuthenticatedUser,
    dto: UpdateBoutiqueDto,
  ): Promise<BoutiqueResponseDto> {
    const changes: BoutiqueChanges = {
      ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
      ...(dto.adresse !== undefined ? { adresse: dto.adresse.trim() } : {}),
      ...(dto.telephone !== undefined
        ? { telephone: dto.telephone.trim() }
        : {}),
      ...(dto.plafondRemisePct !== undefined
        ? { plafondRemisePct: dto.plafondRemisePct }
        : {}),
    };
    return toResponse(
      await this.repository.update(current.boutiqueId, changes),
    );
  }
}

function toResponse(boutique: Boutique): BoutiqueResponseDto {
  return {
    id: boutique.id,
    nom: boutique.nom,
    adresse: boutique.adresse,
    telephone: boutique.telephone,
    logoUrl: boutique.logoUrl,
    plafondRemisePct: boutique.plafondRemisePct,
  };
}
