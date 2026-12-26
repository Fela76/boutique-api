import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import { checkNewPassword } from '../../common/validation/password';
import { validationException } from '../../common/validation/validation-error';
import type { AuthenticatedUser } from '../../types/auth';
import { PasswordHasher } from '../auth/password-hasher';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
} from '../auth/repositories/auth-repository.interface';
import type {
  CreateUserDto,
  ListUsersQueryDto,
  ResetPasswordDto,
  UpdateUserDto,
  UserResponseDto,
} from './dto/user.dto';
import {
  USERS_REPOSITORY,
  type IUsersRepository,
  type UserChanges,
} from './repositories/users-repository.interface';

@Injectable()
export class UsersService {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly repository: IUsersRepository,
    @Inject(AUTH_REPOSITORY) private readonly sessions: IAuthRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async list(
    current: AuthenticatedUser,
    query: ListUsersQueryDto,
  ): Promise<PaginatedResult<UserResponseDto>> {
    const { items, total } = await this.repository.list(current.boutiqueId, {
      ...(query.search !== undefined ? { search: query.search } : {}),
      skip: query.skip,
      take: query.limit,
      sortOrder: query.sortOrder,
    });
    return new PaginatedResult({
      items: items.map(toResponse),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async create(
    current: AuthenticatedUser,
    dto: CreateUserDto,
  ): Promise<UserResponseDto> {
    const identifiant = dto.identifiant.trim();
    if (await this.repository.identifiantExists(identifiant)) {
      throw new AppException({
        code: ErrorCode.IDENTIFIANT_ALREADY_USED,
        status: HttpStatus.CONFLICT,
        message: `L'identifiant « ${identifiant} » est déjà utilisé.`,
      });
    }
    const user = await this.repository.create(
      current.boutiqueId,
      {
        nom: dto.nom.trim(),
        identifiant,
        passwordHash: await this.hasher.hash(dto.motDePasseProvisoire),
        role: dto.role,
      },
      { userId: current.userId, deviceId: current.deviceId },
    );
    return toResponse(user);
  }

  async update(
    current: AuthenticatedUser,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    if (
      id === current.userId &&
      (dto.actif === false || dto.role === 'VENDEUR')
    ) {
      throw new BadRequestException(
        'Vous ne pouvez pas désactiver votre propre compte ni retirer vos droits.',
      );
    }
    const changes: UserChanges = {
      ...(dto.nom !== undefined ? { nom: dto.nom.trim() } : {}),
      ...(dto.role !== undefined ? { role: dto.role } : {}),
      ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
    };
    const user = await this.repository.update(id, current.boutiqueId, changes);
    if (user === null) {
      throw new NotFoundException('Compte introuvable.');
    }
    if (dto.actif === false || dto.role !== undefined) {
      // Le jeton porte le rôle : on force une reconnexion.
      await this.sessions.revokeAllSessions(id);
    }
    return toResponse(user);
  }

  async resetPassword(
    current: AuthenticatedUser,
    id: string,
    dto: ResetPasswordDto,
  ): Promise<void> {
    const target = await this.repository.findById(id, current.boutiqueId);
    if (target === null) {
      throw new NotFoundException('Compte introuvable.');
    }
    const weak = checkNewPassword(dto.motDePasseProvisoire, target.identifiant);
    if (weak !== null) {
      throw validationException([
        { field: 'motDePasseProvisoire', code: weak },
      ]);
    }
    const hash = await this.hasher.hash(dto.motDePasseProvisoire);
    const done = await this.repository.setTemporaryPassword(
      id,
      current.boutiqueId,
      hash,
    );
    if (!done) {
      throw new NotFoundException('Compte introuvable.');
    }
    await this.sessions.revokeAllSessions(id);
  }
}

function toResponse(user: User): UserResponseDto {
  return {
    id: user.id,
    nom: user.nom,
    identifiant: user.identifiant,
    role: user.role,
    actif: user.actif,
    doitChangerMdp: user.doitChangerMdp,
    createdAt: user.createdAt.toISOString(),
  };
}
