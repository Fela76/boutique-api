import { Injectable } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import type {
  IUsersRepository,
  NewUser,
  UserChanges,
  UserListFilters,
} from './users-repository.interface';

@Injectable()
export class PrismaUsersRepository implements IUsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    boutiqueId: string,
    filters: UserListFilters,
  ): Promise<{ items: User[]; total: number }> {
    const search = filters.search?.trim();
    const where: Prisma.UserWhereInput = {
      boutiqueId,
      ...(search !== undefined && search !== ''
        ? {
            OR: [
              { nom: { contains: search, mode: 'insensitive' } },
              { identifiant: { contains: search } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      // eslint-disable-next-line boutique/require-boutique-id-filter -- `where` construit plus haut, il contient boutiqueId
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: filters.sortOrder },
        skip: filters.skip,
        take: filters.take,
      }),
      // eslint-disable-next-line boutique/require-boutique-id-filter -- même `where`, avec boutiqueId
      this.prisma.user.count({ where }),
    ]);
    return { items, total };
  }

  findById(id: string, boutiqueId: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { id, boutiqueId } });
  }

  async identifiantExists(identifiant: string): Promise<boolean> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- l'identifiant est unique sur toute la plateforme
    const count = await this.prisma.user.count({
      where: { identifiant: { equals: identifiant, mode: 'insensitive' } },
    });
    return count > 0;
  }

  create(
    boutiqueId: string,
    data: NewUser,
    actor?: { userId: string; deviceId: string | null },
  ): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { ...data, boutiqueId, doitChangerMdp: true },
      });
      await recordAudit(tx, {
        boutiqueId,
        userId: actor?.userId ?? null,
        deviceId: actor?.deviceId ?? null,
        action: 'user.create',
        entityType: 'user',
        entityId: user.id,
        apres: {
          nom: user.nom,
          identifiant: user.identifiant,
          role: user.role,
        },
      });
      return user;
    });
  }

  async update(
    id: string,
    boutiqueId: string,
    changes: UserChanges,
  ): Promise<User | null> {
    const { count } = await this.prisma.user.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    return count === 1 ? this.findById(id, boutiqueId) : null;
  }

  async setTemporaryPassword(
    id: string,
    boutiqueId: string,
    passwordHash: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.user.updateMany({
      where: { id, boutiqueId },
      data: {
        passwordHash,
        doitChangerMdp: true,
        echecsConnexion: 0,
        bloqueJusqua: null,
      },
    });
    return count === 1;
  }
}
