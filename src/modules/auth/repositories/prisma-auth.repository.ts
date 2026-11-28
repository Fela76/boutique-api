import { Injectable } from '@nestjs/common';
import type { Device, User, UserSession } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { IAuthRepository, NewSession } from './auth-repository.interface';

/**
 * Seule classe du module qui touche Prisma. Les requêtes sur `user` se font
 * par identifiant unique, avant toute connaissance de la boutique : c'est le
 * cas légitime d'exception à la règle `require-boutique-id-filter`.
 */
@Injectable()
export class PrismaAuthRepository implements IAuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findUserByIdentifiant(identifiant: string): Promise<User | null> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- connexion : la boutique n'est pas encore connue
    return this.prisma.user.findUnique({ where: { identifiant } });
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

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- utilisateur courant, identifié par son jeton
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, doitChangerMdp: false },
    });
  }
}
