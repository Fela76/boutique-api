import type { PrismaService } from '../../../prisma/prisma.service';
import type { EditableKind, EditableRecord } from './sync-repository.interface';

export async function findEditableRecord(
  prisma: PrismaService,
  boutiqueId: string,
  kind: EditableKind,
  id: string,
): Promise<EditableRecord | null> {
  const where = { id, boutiqueId };
  switch (kind) {
    case 'product': {
      const row = await prisma.product.findFirst({ where });
      if (row === null) return null;
      return {
        updatedAt: row.updatedAt,
        values: {
          nom: row.nom,
          categoryId: row.categoryId,
          supplierId: row.supplierId,
          prixVente: Number(row.prixVente),
          prixAchat: Number(row.prixAchat),
          seuilAlerte: Number(row.seuilAlerte),
          datePeremption:
            row.datePeremption?.toISOString().slice(0, 10) ?? null,
          codeBarres: row.codeBarres,
          actif: row.actif,
        },
      };
    }
    case 'customer': {
      const row = await prisma.customer.findFirst({ where });
      if (row === null) return null;
      return {
        updatedAt: row.updatedAt,
        values: {
          nom: row.nom,
          telephone: row.telephone,
          quartier: row.quartier,
          adresse: row.adresse,
          observations: row.observations,
          actif: row.actif,
        },
      };
    }
    case 'supplier': {
      const row = await prisma.supplier.findFirst({ where });
      if (row === null) return null;
      return {
        updatedAt: row.updatedAt,
        values: {
          nom: row.nom,
          contact: row.contact,
          telephone: row.telephone,
          quartier: row.quartier,
          adresse: row.adresse,
          email: row.email,
          actif: row.actif,
        },
      };
    }
    case 'category': {
      const row = await prisma.category.findFirst({ where });
      if (row === null) return null;
      return {
        updatedAt: row.updatedAt,
        values: { nom: row.nom, actif: row.actif },
      };
    }
  }
}
