import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../../types/auth';
import {
  ALLOW_PENDING_PASSWORD_KEY,
  PERMISSION_KEY,
} from '../decorators/require-permission.decorator';
import { AppException } from '../errors/app-exception';
import { PermissionGuard } from './permission.guard';

const vendeur: AuthenticatedUser = {
  userId: 'u1',
  sessionId: 's1',
  boutiqueId: 'b1',
  role: 'VENDEUR',
  deviceId: null,
  mustChangePassword: false,
};

function contextFor(user: AuthenticatedUser | undefined): ExecutionContext {
  const handler = (): void => undefined;
  return {
    getHandler: () => handler,
    getClass: () => PermissionGuard,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

function reflectorWith(metadata: Record<string, unknown>): Reflector {
  const reflector = new Reflector();
  jest
    .spyOn(reflector, 'getAllAndOverride')
    .mockImplementation((key: unknown) =>
      typeof key === 'string' ? metadata[key] : undefined,
    );
  return reflector;
}

describe('PermissionGuard', () => {
  it('laisse passer une route publique', () => {
    const guard = new PermissionGuard(reflectorWith({}));
    expect(guard.canActivate(contextFor(undefined))).toBe(true);
  });

  it('laisse passer un rôle qui porte la permission', () => {
    const guard = new PermissionGuard(
      reflectorWith({ [PERMISSION_KEY]: 'sales.create' }),
    );
    expect(guard.canActivate(contextFor(vendeur))).toBe(true);
  });

  it('refuse un rôle sans la permission', () => {
    const guard = new PermissionGuard(
      reflectorWith({ [PERMISSION_KEY]: 'sales.cancel' }),
    );
    expect(() => guard.canActivate(contextFor(vendeur))).toThrow(
      ForbiddenException,
    );
  });

  it('bloque tant que le mot de passe provisoire n’est pas changé', () => {
    const guard = new PermissionGuard(reflectorWith({}));
    const pending = { ...vendeur, mustChangePassword: true };
    expect(() => guard.canActivate(contextFor(pending))).toThrow(AppException);
  });

  it('laisse passer les routes autorisées pendant ce changement', () => {
    const guard = new PermissionGuard(
      reflectorWith({ [ALLOW_PENDING_PASSWORD_KEY]: true }),
    );
    const pending = { ...vendeur, mustChangePassword: true };
    expect(guard.canActivate(contextFor(pending))).toBe(true);
  });
});
