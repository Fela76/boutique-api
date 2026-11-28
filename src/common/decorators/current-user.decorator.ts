import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../types/auth';

type RequestWithUser = Request & { user?: AuthenticatedUser };

/** Utilisateur posé par `JwtStrategy`. Refuse si la route est publique. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    if (request.user === undefined) {
      throw new UnauthorizedException();
    }
    return request.user;
  },
);
