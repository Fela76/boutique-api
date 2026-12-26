import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-code';
import { SYNC_REFUSAL_PREFIX } from '../../common/validation/validation-error';
import { hasPermission } from '../../common/access/permission-catalog';
import { isAppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  PushDto,
  PushOperationDto,
  PushResponseDto,
  PushResultDto,
} from './dto/sync.dto';
import {
  SYNC_REPOSITORY,
  type ISyncRepository,
  type StoredOperation,
} from './repositories/sync-repository.interface';
import { OPERATION_PERMISSIONS, SyncHandlers } from './sync-handlers';

/** Appareil « inconnu » (navigateur sans appareil enregistré) : la colonne ne peut pas être vide. */
export const NO_DEVICE_ID = '00000000-0000-0000-0000-000000000000';

/** Une réservation jamais terminée au bout de ce délai est reprise par l'envoi suivant. */
const STALE_AFTER_MS = 2 * 60 * 1000;

function result(
  opId: string,
  statut: PushResultDto['statut'],
  erreur: string | null = null,
  code: string | null = null,
): PushResultDto {
  return { opId, statut, erreur, code };
}

function fromStored(stored: StoredOperation): PushResultDto {
  return stored.enCours
    ? result(
        stored.opId,
        'EN_ATTENTE',
        'Cette opération est en cours de traitement.',
      )
    : result(
        stored.opId,
        stored.statut,
        stored.erreur,
        stored.statut === 'REJETEE' &&
          stored.erreur?.startsWith(SYNC_REFUSAL_PREFIX) === true
          ? ErrorCode.VALIDATION_ERROR
          : null,
      );
}

/**
 * `POST /sync/push` (SYN-01 à SYN-15) : applique les opérations de l'appareil dans l'ordre. Chacune
 * est réservée par son `op_id` avant d'être appliquée : la rejouer renvoie le même résultat sans
 * rien refaire. Un refus métier est définitif (REJETEE) ; une panne passagère se rejoue (EN_ATTENTE).
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @Inject(SYNC_REPOSITORY) private readonly repository: ISyncRepository,
    private readonly handlers: SyncHandlers,
  ) {}

  async push(
    current: AuthenticatedUser,
    dto: PushDto,
    now: Date = new Date(),
  ): Promise<PushResponseDto> {
    const results: PushResultDto[] = [];
    let blocked = false;
    for (const op of dto.operations) {
      // Une opération à renvoyer retient les suivantes : le paiement d'un achat ne doit pas
      // passer (et être refusé pour toujours) avant que l'achat soit créé (SYN-06).
      const outcome: PushResultDto = blocked
        ? result(
            op.opId,
            'EN_ATTENTE',
            'Une opération précédente doit passer d’abord.',
          )
        : await this.pushOne(current, op, now);
      blocked ||= outcome.statut === 'EN_ATTENTE';
      results.push(outcome);
    }
    if (current.deviceId !== null) {
      await this.repository.touchDevice(
        current.boutiqueId,
        current.deviceId,
        now,
      );
    }
    return { resultats: results };
  }

  /** Le résultat d'une opération ; pour une vente enregistrée, avec son numéro de reçu définitif. */
  private async pushOne(
    current: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<PushResultDto> {
    const outcome = await this.pushOneCore(current, op, now);
    if (
      op.type !== 'sale.create' ||
      (outcome.statut !== 'APPLIQUEE' && outcome.statut !== 'A_VERIFIER')
    ) {
      return outcome;
    }
    return {
      ...outcome,
      numero: await this.repository.saleNumero(current.boutiqueId, op.entityId),
    };
  }

  private async pushOneCore(
    current: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<PushResultDto> {
    const author = await this.author(current, op);
    if (typeof author === 'string') {
      return this.rejected(current, op, author, now);
    }
    const claim = await this.repository.claim(
      {
        opId: op.opId,
        boutiqueId: current.boutiqueId,
        deviceId: current.deviceId ?? NO_DEVICE_ID,
        userId: author.userId,
        type: op.type,
        entityId: op.entityId,
        payload: op.payload,
        now,
      },
      new Date(now.getTime() - STALE_AFTER_MS),
    );
    if (claim.kind === 'known') {
      return fromStored(claim.operation);
    }
    try {
      await this.handlers.apply(author, op, now);
    } catch (error) {
      return this.failed(current, op, error);
    }
    const flagged = await this.repository.hasOpenAnomaly(
      current.boutiqueId,
      this.handlers.entityIdsOf(op),
    );
    const statut = flagged ? 'A_VERIFIER' : 'APPLIQUEE';
    await this.repository.finish(current.boutiqueId, op.opId, statut, null);
    return result(op.opId, statut);
  }

  /**
   * Celui au nom de qui l'opération est faite. Un vendeur n'envoie que les siennes ; l'admin peut
   * envoyer celles des autres (un vendeur a vendu, puis l'admin s'est connecté). Un texte : refus.
   */
  private async author(
    current: AuthenticatedUser,
    op: PushOperationDto,
  ): Promise<AuthenticatedUser | string> {
    const userId = op.userId ?? current.userId;
    if (userId !== current.userId && current.role !== 'ADMIN') {
      return 'Vous ne pouvez envoyer que vos propres opérations.';
    }
    const user =
      userId === current.userId
        ? { id: userId, role: current.role, actif: true }
        : await this.repository.findUser(current.boutiqueId, userId);
    if (user === null || !user.actif) {
      return 'Utilisateur inconnu ou désactivé.';
    }
    if (!hasPermission(user.role, OPERATION_PERMISSIONS[op.type])) {
      return 'Cette opération n’est pas permise pour ce compte.';
    }
    return { ...current, userId: user.id, role: user.role };
  }

  private async rejected(
    current: AuthenticatedUser,
    op: PushOperationDto,
    reason: string,
    now: Date,
  ): Promise<PushResultDto> {
    const claim = await this.repository.claim(
      {
        opId: op.opId,
        boutiqueId: current.boutiqueId,
        deviceId: current.deviceId ?? NO_DEVICE_ID,
        userId: op.userId ?? current.userId,
        type: op.type,
        entityId: op.entityId,
        payload: op.payload,
        now,
      },
      new Date(now.getTime() - STALE_AFTER_MS),
    );
    if (claim.kind === 'known') {
      return fromStored(claim.operation);
    }
    await this.repository.finish(
      current.boutiqueId,
      op.opId,
      'REJETEE',
      reason,
    );
    return result(op.opId, 'REJETEE', reason);
  }

  private async failed(
    current: AuthenticatedUser,
    op: PushOperationDto,
    error: unknown,
  ): Promise<PushResultDto> {
    if (error instanceof HttpException && error.getStatus() < 500) {
      // Refus métier : définitif, l'appareil garde l'opération en erreur pour que l'admin la voie.
      const message = this.messageOf(error);
      await this.repository.finish(
        current.boutiqueId,
        op.opId,
        'REJETEE',
        message,
      );
      return result(
        op.opId,
        'REJETEE',
        message,
        isAppException(error) ? error.code : null,
      );
    }
    // Panne passagère : on libère la réservation, l'appareil réessaiera.
    this.logger.error(
      `Opération ${op.opId} (${op.type}) non appliquée : ${error instanceof Error ? error.message : String(error)}`,
    );
    await this.repository.release(current.boutiqueId, op.opId);
    return result(
      op.opId,
      'EN_ATTENTE',
      'Le serveur n’a pas pu traiter cette opération.',
    );
  }

  private messageOf(error: HttpException): string {
    const body = error.getResponse();
    if (typeof body === 'string') return body;
    const message = (body as { message?: string | string[] }).message;
    if (Array.isArray(message)) return message.join(' ; ');
    return message ?? error.message;
  }
}
