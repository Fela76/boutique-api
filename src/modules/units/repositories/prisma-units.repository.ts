import { Injectable } from '@nestjs/common';
import type { Unit } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  IUnitsRepository,
  NewUnit,
  UnitChanges,
} from './units-repository.interface';

@Injectable()
export class PrismaUnitsRepository implements IUnitsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(boutiqueId: string): Promise<Unit[]> {
    return this.prisma.unit.findMany({
      where: { boutiqueId },
      // `ordre` d'abord (profils ordonnés, ADR 0013) ; à 0 partout (profil GENERAL) le tri reste celui par nom.
      orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
    });
  }

  create(boutiqueId: string, data: NewUnit): Promise<Unit> {
    return this.prisma.unit.create({
      data: { ...data, id: data.id ?? randomUUID(), boutiqueId },
    });
  }

  async update(
    id: string,
    boutiqueId: string,
    changes: UnitChanges,
  ): Promise<Unit | null> {
    const { count } = await this.prisma.unit.updateMany({
      where: { id, boutiqueId },
      data: changes,
    });
    if (count !== 1) {
      return null;
    }
    return this.prisma.unit.findFirst({ where: { id, boutiqueId } });
  }
}
