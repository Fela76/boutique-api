import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Boutique } from '@prisma/client';
import {
  IMAGE_STORAGE,
  type IImageStorage,
} from '../../common/images/image-storage';
import { storeSmallImage } from '../../common/images/small-image';
import type { AuthenticatedUser } from '../../types/auth';
import { toBoutiqueResponse } from './boutique-view';
import type {
  BoutiqueResponseDto,
  UpdateBoutiqueDto,
} from './dto/boutique.dto';
import {
  BOUTIQUE_REPOSITORY,
  type BoutiqueChanges,
  type IBoutiqueRepository,
} from './repositories/boutique-repository.interface';

/** Texte facultatif : espaces retirés, vide = pas de valeur. */
function optional(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Ne garde dans l'objet que les champs réellement envoyés. */
function defined(values: Record<string, unknown>): BoutiqueChanges {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  );
}

export function changesOf(dto: UpdateBoutiqueDto): BoutiqueChanges {
  return defined({
    nom: dto.nom?.trim(),
    slogan: optional(dto.slogan),
    adresse: optional(dto.adresse),
    quartier: optional(dto.quartier),
    ville: optional(dto.ville),
    telephone: optional(dto.telephone),
    telephone2: optional(dto.telephone2),
    whatsapp: optional(dto.whatsapp),
    email: optional(dto.email),
    rccm: optional(dto.rccm),
    nif: optional(dto.nif),
    messageRecu: optional(dto.messageRecu),
    numeroMarchand: optional(dto.numeroMarchand),
    plafondRemisePct: dto.plafondRemisePct,
    recuAfficheLogo: dto.recuAfficheLogo,
    recuAfficheAdresse: dto.recuAfficheAdresse,
    recuAfficheTelephones: dto.recuAfficheTelephones,
    recuAfficheLegal: dto.recuAfficheLegal,
    recuAfficheQr: dto.recuAfficheQr,
    recuLargeurMm: dto.recuLargeurMm,
    moyensPaiement: dto.moyensPaiement,
  });
}

@Injectable()
export class BoutiqueService {
  constructor(
    @Inject(BOUTIQUE_REPOSITORY)
    private readonly repository: IBoutiqueRepository,
    @Inject(IMAGE_STORAGE) private readonly images: IImageStorage,
  ) {}

  async get(current: AuthenticatedUser): Promise<BoutiqueResponseDto> {
    return toBoutiqueResponse(await this.require(current), current.role);
  }

  async update(
    current: AuthenticatedUser,
    dto: UpdateBoutiqueDto,
  ): Promise<BoutiqueResponseDto> {
    return this.save(current, changesOf(dto));
  }

  /** Remplace le logo : le service d'images rend l'adresse à garder. */
  async setLogo(
    current: AuthenticatedUser,
    image: string,
  ): Promise<BoutiqueResponseDto> {
    const logoUrl = await storeSmallImage(this.images, image);
    return this.save(current, { logoUrl });
  }

  removeLogo(current: AuthenticatedUser): Promise<BoutiqueResponseDto> {
    return this.save(current, { logoUrl: null });
  }

  private async save(
    current: AuthenticatedUser,
    changes: BoutiqueChanges,
  ): Promise<BoutiqueResponseDto> {
    const boutique = await this.repository.update(current.boutiqueId, changes, {
      userId: current.userId,
      deviceId: current.deviceId,
    });
    return toBoutiqueResponse(boutique, current.role);
  }

  private async require(current: AuthenticatedUser): Promise<Boutique> {
    const boutique = await this.repository.findById(current.boutiqueId);
    if (boutique === null) {
      throw new NotFoundException('Boutique introuvable.');
    }
    return boutique;
  }
}
