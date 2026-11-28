import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Seule porte vers la base. Seuls les repositories l'injectent (ADR-0002) :
 * un service métier n'utilise jamais PrismaService directement.
 *
 * La connexion est ouverte à la première requête (comportement par défaut de
 * Prisma) : l'application démarre même si la base Neon est en veille.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
