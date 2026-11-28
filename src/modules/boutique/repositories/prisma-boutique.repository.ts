import { Injectable } from '@nestjs/common';
import type { Boutique } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  BoutiqueChanges,
  IBoutiqueRepository,
} from './boutique-repository.interface';

@Injectable()
export class PrismaBoutiqueRepository implements IBoutiqueRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(boutiqueId: string): Promise<Boutique | null> {
    return this.prisma.boutique.findUnique({ where: { id: boutiqueId } });
  }

  update(boutiqueId: string, changes: BoutiqueChanges): Promise<Boutique> {
    return this.prisma.boutique.update({
      where: { id: boutiqueId },
      data: changes,
    });
  }
}
