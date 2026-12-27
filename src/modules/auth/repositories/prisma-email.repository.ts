import { Injectable } from '@nestjs/common';
import type { EmailVerification, User } from '@prisma/client';
import type { MailBranding } from '../../../common/mail/mail-layout';
import { recordAudit } from '../../audit-logs/audit-log';
import { PrismaService } from '../../../prisma/prisma.service';
import type { IEmailRepository } from './email-repository.interface';

@Injectable()
export class PrismaEmailRepository implements IEmailRepository {
  constructor(private readonly prisma: PrismaService) {}

  findUserById(userId: string): Promise<User | null> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- utilisateur issu d'une session déjà vérifiée
    return this.prisma.user.findUnique({ where: { id: userId } });
  }

  findUserByEmail(email: string): Promise<User | null> {
    // eslint-disable-next-line boutique/require-boutique-id-filter -- e-mail unique sur toute la plateforme
    return this.prisma.user.findUnique({ where: { email } });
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

  findPending(userId: string): Promise<EmailVerification | null> {
    return this.prisma.emailVerification.findFirst({ where: { userId } });
  }

  async replacePending(input: {
    userId: string;
    newEmail: string;
    codeHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.emailVerification.deleteMany({
        where: { userId: input.userId },
      }),
      this.prisma.emailVerification.create({ data: input }),
    ]);
  }

  async addFailedAttempt(id: string): Promise<number> {
    const row = await this.prisma.emailVerification.update({
      where: { id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    return row.attempts;
  }

  async deletePending(userId: string): Promise<void> {
    await this.prisma.emailVerification.deleteMany({ where: { userId } });
  }

  confirmEmail(user: User, newEmail: string, now: Date): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      // eslint-disable-next-line boutique/require-boutique-id-filter -- utilisateur issu d'une session déjà vérifiée
      await tx.user.update({
        where: { id: user.id },
        data: { email: newEmail, emailVerifiedAt: now },
      });
      await tx.emailVerification.deleteMany({ where: { userId: user.id } });
      await recordAudit(tx, {
        boutiqueId: user.boutiqueId,
        userId: user.id,
        action: 'user.email',
        entityType: 'user',
        entityId: user.id,
        // Aucune adresse dans le journal : seulement ce qui a changé.
        avant: { aUnEmail: user.email !== null },
        apres: { aUnEmail: true, verifie: true },
      });
    });
  }
}
