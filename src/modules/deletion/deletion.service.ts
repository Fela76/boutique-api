import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import {
  DELETION_REPOSITORY,
  type Blocker,
  type DeletableKind,
  type IDeletionRepository,
} from './repositories/deletion-repository.interface';

const NOT_FOUND: Record<DeletableKind, string> = {
  category: 'Catégorie introuvable.',
  customer: 'Client introuvable.',
  supplier: 'Fournisseur introuvable.',
  product: 'Produit introuvable.',
  expense: 'Dépense introuvable.',
  expenseCategory: 'Catégorie de dépenses introuvable.',
  purchase: 'Achat introuvable.',
  user: 'Utilisateur introuvable.',
  device: 'Appareil introuvable.',
};

/** « 3 ventes, 1 remboursement » : ce qui empêche la suppression, en une phrase. */
export function describeBlockers(blockers: readonly Blocker[]): string {
  return blockers.map((b) => `${String(b.count)} ${b.what}`).join(', ');
}

/**
 * Suppression par l'admin d'une fiche qui n'a aucun historique. Une fiche déjà utilisée (vendue,
 * achetée, comptée…) ne s'efface jamais : elle se désactive, et son historique reste lisible.
 */
@Injectable()
export class DeletionService {
  constructor(
    @Inject(DELETION_REPOSITORY)
    private readonly repository: IDeletionRepository,
  ) {}

  async remove(
    current: AuthenticatedUser,
    kind: DeletableKind,
    id: string,
  ): Promise<void> {
    const found = await this.repository.find(current.boutiqueId, kind, id);
    if (found === null) throw new NotFoundException(NOT_FOUND[kind]);

    if (kind === 'device' && id === current.deviceId) {
      throw new AppException({
        code: ErrorCode.CANNOT_DELETE_HAS_HISTORY,
        status: HttpStatus.CONFLICT,
        message:
          "Vous ne pouvez pas supprimer l'appareil que vous utilisez en ce moment.",
      });
    }
    if (kind === 'user') {
      if (id === current.userId) {
        throw new AppException({
          code: ErrorCode.CANNOT_DELETE_HAS_HISTORY,
          status: HttpStatus.CONFLICT,
          message: 'Vous ne pouvez pas supprimer votre propre compte.',
        });
      }
      const others = await this.repository.otherActiveAdmins(
        current.boutiqueId,
        id,
      );
      if (found.role === 'ADMIN' && found.actif === true && others === 0) {
        throw new AppException({
          code: ErrorCode.CANNOT_DELETE_HAS_HISTORY,
          status: HttpStatus.CONFLICT,
          message: 'Il faut garder au moins un administrateur actif.',
        });
      }
    }

    const blockers = await this.repository.blockers(
      current.boutiqueId,
      kind,
      id,
    );
    if (blockers.length > 0) {
      throw new AppException({
        code: ErrorCode.CANNOT_DELETE_HAS_HISTORY,
        status: HttpStatus.CONFLICT,
        message: `« ${found.label} » ne peut pas être supprimé : il a déjà ${describeBlockers(blockers)}. Désactivez-le à la place.`,
        details: { blockers },
      });
    }
    await this.repository.remove(current.boutiqueId, kind, id, {
      userId: current.userId,
      deviceId: current.deviceId,
      label: found.label,
    });
  }
}
