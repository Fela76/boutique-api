import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../types/auth';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
} from '../../modules/auth/repositories/auth-repository.interface';
import { AppException } from '../errors/app-exception';
import { ErrorCode } from '../errors/error-code';

type RequestWithUser = Request & { user?: AuthenticatedUser };

/**
 * Garde globale, après `JwtAuthGuard` : un jeton d'accès reste valable 15 minutes, mais l'appareil
 * qu'il porte a pu être retiré par l'administrateur entre-temps. On relit donc l'état de l'appareil
 * à chaque appel : la coupure est immédiate, sans attendre l'expiration du jeton (A-40).
 * (Un compte désactivé garde son propre parcours : `/auth/me` répond ACCOUNT_DISABLED.)
 */
@Injectable()
export class SessionActiveGuard implements CanActivate {
  constructor(
    @Inject(AUTH_REPOSITORY) private readonly repository: IAuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user === undefined) {
      // Route publique : JwtAuthGuard l'a déjà laissée passer.
      return true;
    }
    const status = await this.repository.findSessionStatus(user.sessionId);
    if (status?.deviceActive === false) {
      throw new AppException({
        code: ErrorCode.DEVICE_REVOKED,
        status: HttpStatus.UNAUTHORIZED,
        message:
          "Cet appareil a été retiré par l'administrateur. Demandez-lui de le réactiver.",
      });
    }
    return true;
  }
}
