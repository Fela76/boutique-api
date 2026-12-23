import {
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import {
  IMAGE_STORAGE,
  type IImageStorage,
} from '../../common/images/image-storage';
import { storeSmallImage } from '../../common/images/small-image';
import type { AuthenticatedUser } from '../../types/auth';
import { sessionUserOf } from './auth-session-user';
import type { SessionUserDto } from './dto/auth-response.dto';
import type {
  ChangeIdentifiantDto,
  MySessionDto,
  UpdateProfileDto,
} from './dto/profile.dto';
import { PasswordHasher } from './password-hasher';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
  type ProfileChanges,
} from './repositories/auth-repository.interface';

/** Mon profil : nom, téléphone, photo, identifiant de connexion, appareils connectés. */
@Injectable()
export class AuthProfileService {
  constructor(
    @Inject(AUTH_REPOSITORY) private readonly repository: IAuthRepository,
    @Inject(IMAGE_STORAGE) private readonly images: IImageStorage,
    private readonly hasher: PasswordHasher,
  ) {}

  async update(
    current: AuthenticatedUser,
    dto: UpdateProfileDto,
  ): Promise<SessionUserDto> {
    const changes: ProfileChanges = {
      ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
      ...(dto.telephone !== undefined
        ? {
            telephone:
              dto.telephone.trim() === '' ? null : dto.telephone.trim(),
          }
        : {}),
      ...(dto.photo !== undefined
        ? {
            photoUrl:
              dto.photo === null
                ? null
                : await storeSmallImage(this.images, dto.photo),
          }
        : {}),
    };
    const user = await this.repository.updateProfile(current.userId, changes);
    return await sessionUserOf(this.repository, user, current.deviceId);
  }

  /** Le mot de passe actuel est exigé ; l'identifiant doit être libre sur toute la plateforme. */
  async changeIdentifiant(
    current: AuthenticatedUser,
    dto: ChangeIdentifiantDto,
  ): Promise<SessionUserDto> {
    const user = await this.requireUser(current.userId);
    if (!(await this.hasher.verify(dto.motDePasse, user.passwordHash))) {
      throw new AppException({
        code: ErrorCode.WRONG_PASSWORD,
        status: HttpStatus.FORBIDDEN,
        message: 'Mot de passe actuel incorrect.',
      });
    }
    const identifiant = dto.identifiant.trim();
    if (identifiant !== user.identifiant) {
      const taken = await this.repository.findUserByIdentifiant(identifiant);
      if (taken !== null) throw identifiantUsed(identifiant);
      try {
        const updated = await this.repository.updateIdentifiant(
          user,
          identifiant,
        );
        return await sessionUserOf(this.repository, updated, current.deviceId);
      } catch (error) {
        if (isUniqueViolation(error)) throw identifiantUsed(identifiant);
        throw error;
      }
    }
    return await sessionUserOf(this.repository, user, current.deviceId);
  }

  async sessions(current: AuthenticatedUser): Promise<MySessionDto[]> {
    const rows = await this.repository.listActiveSessions(current.userId);
    return rows.map((row) => ({
      id: row.id,
      appareil: row.device?.nom ?? null,
      dernierUsageAt: row.dernierUsageAt.toISOString(),
      creeeLe: row.createdAt.toISOString(),
      courant: row.id === current.sessionId,
    }));
  }

  /** Ferme toutes mes connexions sauf celle-ci ; ces appareils devront se reconnecter. */
  async signOutOthers(current: AuthenticatedUser): Promise<void> {
    await this.repository.revokeOtherSessions(
      current.userId,
      current.sessionId,
    );
  }

  private async requireUser(userId: string): Promise<User> {
    const user = await this.repository.findUserById(userId);
    if (user === null) {
      throw new UnauthorizedException('Session expirée. Reconnectez-vous.');
    }
    return user;
  }
}

function identifiantUsed(identifiant: string): AppException {
  return new AppException({
    code: ErrorCode.IDENTIFIANT_ALREADY_USED,
    status: HttpStatus.CONFLICT,
    message: `L'identifiant « ${identifiant} » est déjà utilisé.`,
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
