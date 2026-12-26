import { Injectable } from '@nestjs/common';
import type { Device, User, UserSession } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import type {
  ActiveSession,
  IAuthRepository,
  NewSession,
  ProfileChanges,
  SessionStatus,
} from './auth-repository.interface';

/**
 * Seule classe du module qui touche Prisma. Les requêtes sur `user` se font
 * par identifiant unique, avant toute connaissance de la boutique : c'est le
 * cas légitime d'exception à la règle `require-boutique-id-filter`.
 */
@Injectable()
export class PrismaAuthRepository implements IAuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Un identifiant saisi est mis en minuscules ; un compte créé avant cette règle peut en avoir
   * des majuscules : on cherche d'abord l'identifiant exact, puis sans tenir compte de la casse.
   */
  async findUserByIdentifiant(identifiant: string): Promise<User | null> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- connexion : la boutique n'est pas encore connue
    const exact = await this.prisma.user.findUnique({ where: { identifiant } });
    if (exact !== null) {
      return exact;
    }
    // eslint-disable-next-line boutique/require-boutique-id-filter -- connexion : la boutique n'est pas encore connue
    return this.prisma.user.findFirst({
      where: { identifiant: { equals: identifiant, mode: 'insensitive' } },
      orderBy: { createdAt: 'asc' },
    });
  }

  findUserById(userId: string): Promise<User | null> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- identifiant issu d'une session déjà vérifiée
    return this.prisma.user.findUnique({ where: { id: userId } });
  }

  findActiveDevice(
    deviceId: string,
    boutiqueId: string,
  ): Promise<Device | null> {
    return this.prisma.device.findFirst({
      where: { id: deviceId, boutiqueId, actif: true },
    });
  }

  findDevice(deviceId: string): Promise<Device | null> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- l'identifiant vient d'une session déjà authentifiée de la boutique
    return this.prisma.device.findUnique({ where: { id: deviceId } });
  }

  async setSessionDevice(sessionId: string, deviceId: string): Promise<void> {
    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { deviceId },
    });
  }

  async findSessionStatus(sessionId: string): Promise<SessionStatus | null> {
    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      select: { revoqueAt: true, device: { select: { actif: true } } },
    });
    if (session === null) return null;
    return {
      revoked: session.revoqueAt !== null,
      deviceActive: session.device === null ? null : session.device.actif,
    };
  }

  async recordFailedLogin(
    userId: string,
    echecs: number,
    bloqueJusqua: Date | null,
  ): Promise<void> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- connexion : la boutique n'est pas encore connue
    await this.prisma.user.update({
      where: { id: userId },
      data: { echecsConnexion: echecs, bloqueJusqua },
    });
  }

  async resetFailedLogins(userId: string): Promise<void> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- connexion : la boutique n'est pas encore connue
    await this.prisma.user.update({
      where: { id: userId },
      data: { echecsConnexion: 0, bloqueJusqua: null },
    });
  }

  async createSession(session: NewSession): Promise<void> {
    await this.prisma.userSession.create({ data: session });
  }

  findSession(sessionId: string): Promise<UserSession | null> {
    return this.prisma.userSession.findUnique({ where: { id: sessionId } });
  }

  async rotateSession(
    sessionId: string,
    previousHash: string,
    nextHash: string,
    expireAt: Date,
  ): Promise<boolean> {
    // Écriture conditionnée sur l'état (motif repris de SmartSMS) : deux
    // renouvellements simultanés ne peuvent pas réussir tous les deux.
    const { count } = await this.prisma.userSession.updateMany({
      where: { id: sessionId, refreshHash: previousHash, revoqueAt: null },
      data: { refreshHash: nextHash, expireAt, dernierUsageAt: new Date() },
    });
    return count === 1;
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revoqueAt: null },
      data: { revoqueAt: new Date() },
    });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { userId, revoqueAt: null },
      data: { revoqueAt: new Date() },
    });
  }

  async revokeOtherSessions(
    userId: string,
    exceptSessionId: string,
    deviceId?: string,
  ): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: {
        userId,
        revoqueAt: null,
        id: { not: exceptSessionId },
        ...(deviceId !== undefined ? { deviceId } : {}),
      },
      data: { revoqueAt: new Date() },
    });
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- utilisateur courant, identifié par son jeton
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, doitChangerMdp: false },
    });
  }

  updateProfile(userId: string, changes: ProfileChanges): Promise<User> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- utilisateur issu d'une session déjà vérifiée
    return this.prisma.user.update({ where: { id: userId }, data: changes });
  }

  updateIdentifiant(user: User, identifiant: string): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      // eslint-disable-next-line boutique/require-boutique-id-filter -- utilisateur issu d'une session déjà vérifiée
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { identifiant },
      });
      await recordAudit(tx, {
        boutiqueId: user.boutiqueId,
        userId: user.id,
        action: 'user.identifiant',
        entityType: 'user',
        entityId: user.id,
        avant: { identifiant: user.identifiant },
        apres: { identifiant },
      });
      return updated;
    });
  }

  listActiveSessions(userId: string): Promise<ActiveSession[]> {
    return this.prisma.userSession.findMany({
      where: { userId, revoqueAt: null, expireAt: { gt: new Date() } },
      include: { device: { select: { nom: true } } },
      orderBy: { dernierUsageAt: 'desc' },
    });
  }
}
