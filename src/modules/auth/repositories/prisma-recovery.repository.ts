import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { MailBranding } from '../../../common/mail/mail-layout';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import type {
  IRecoveryRepository,
  TokenWithUser,
} from './recovery-repository.interface';

@Injectable()
export class PrismaRecoveryRepository implements IRecoveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByLookup(key: string): Promise<User | null> {
    if (key.includes('@')) {
      // eslint-disable-next-line boutique/require-boutique-id-filter -- personne non connectée : e-mail unique sur la plateforme
      return this.prisma.user.findUnique({ where: { email: key } });
    }
    // eslint-disable-next-line boutique/require-boutique-id-filter -- personne non connectée : identifiant unique sur la plateforme
    return this.prisma.user.findUnique({ where: { identifiant: key } });
  }

  async findBranding(boutiqueId: string): Promise<MailBranding> {
    const boutique = await this.prisma.boutique.findUnique({
      where: { id: boutiqueId },
      select: { nom: true, logoUrl: true, telephone: true },
    });
    return {
      nom: boutique?.nom ?? 'Boutik',
      logoUrl: boutique?.logoUrl ?? null,
      telephone: boutique?.telephone ?? null,
    };
  }

  async replaceToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: input.userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.create({ data: input }),
    ]);
  }

  findToken(tokenHash: string): Promise<TokenWithUser | null> {
    return this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
  }

  resetPassword(input: {
    token: TokenWithUser;
    passwordHash: string;
    now: Date;
  }): Promise<boolean> {
    const { token, passwordHash, now } = input;
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return false;
      // eslint-disable-next-line boutique/require-boutique-id-filter -- compte retrouvé par le jeton, valide et à usage unique
      await tx.user.update({
        where: { id: token.userId },
        data: {
          passwordHash,
          doitChangerMdp: false,
          echecsConnexion: 0,
          bloqueJusqua: null,
        },
      });
      await tx.userSession.updateMany({
        where: { userId: token.userId, revoqueAt: null },
        data: { revoqueAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: token.userId, usedAt: null },
        data: { usedAt: now },
      });
      await recordAudit(tx, {
        boutiqueId: token.user.boutiqueId,
        userId: token.userId,
        action: 'user.password-reset',
        entityType: 'user',
        entityId: token.userId,
        apres: { parLien: true },
      });
      return true;
    });
  }
}
