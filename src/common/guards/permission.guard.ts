import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../types/auth';
import {
  hasPermission,
  type PermissionKey,
} from '../access/permission-catalog';
import {
  ALLOW_PENDING_PASSWORD_KEY,
  PERMISSION_KEY,
} from '../decorators/require-permission.decorator';
import { AppException } from '../errors/app-exception';
import { ErrorCode } from '../errors/error-code';

type RequestWithUser = Request & { user?: AuthenticatedUser };

/**
 * Garde globale, après `JwtAuthGuard` :
 * 1. un mot de passe provisoire bloque tout sauf les routes autorisées ;
 * 2. `@RequirePermission(x)` exige que le rôle porte `x`.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user === undefined) {
      // Route publique : JwtAuthGuard l'a déjà laissée passer.
      return true;
    }

    const allowPending = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_PENDING_PASSWORD_KEY,
      targets,
    );
    if (user.mustChangePassword && allowPending !== true) {
      throw new AppException({
        code: ErrorCode.MUST_CHANGE_PASSWORD,
        status: HttpStatus.FORBIDDEN,
        message: 'Changez votre mot de passe provisoire pour continuer.',
      });
    }

    const permission = this.reflector.getAllAndOverride<
      PermissionKey | undefined
    >(PERMISSION_KEY, targets);
    if (permission !== undefined && !hasPermission(user.role, permission)) {
      throw new ForbiddenException('Permission insuffisante.');
    }
    return true;
  }
}
