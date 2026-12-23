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
    case 'product':
      return findProduct(prisma, where);
    case 'customer':
      return findCustomer(prisma, where);
    case 'supplier':
      return findSupplier(prisma, where);
    case 'expense':
      return findExpense(prisma, boutiqueId, id);
    case 'boutique':
      return findBoutique(prisma, boutiqueId);
    case 'category':
      return findCategory(prisma, where);
  }
}

type Where = { id: string; boutiqueId: string };

async function findProduct(
  prisma: PrismaService,
  where: Where,
): Promise<EditableRecord | null> {
  const row = await prisma.product.findFirst({ where });
  if (row === null) return null;
  return {
    updatedAt: row.updatedAt,
    values: {
      nom: row.nom,
      categoryId: row.categoryId,
      supplierId: row.supplierId,
      prixVente: row.prixVente === null ? null : Number(row.prixVente),
      prixMin: row.prixMin === null ? null : Number(row.prixMin),
      prixMinGros: row.prixMinGros === null ? null : Number(row.prixMinGros),
      prixAchat: Number(row.prixAchat),
      seuilAlerte: Number(row.seuilAlerte),
      datePeremption: row.datePeremption?.toISOString().slice(0, 10) ?? null,
      codeBarres: row.codeBarres,
      actif: row.actif,
    },
  };
}

async function findCustomer(
  prisma: PrismaService,
  where: Where,
): Promise<EditableRecord | null> {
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

async function findSupplier(
  prisma: PrismaService,
  where: Where,
): Promise<EditableRecord | null> {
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

async function findCategory(
  prisma: PrismaService,
  where: Where,
): Promise<EditableRecord | null> {
  const row = await prisma.category.findFirst({ where });
  if (row === null) return null;
  return {
    updatedAt: row.updatedAt,
    values: { nom: row.nom, actif: row.actif },
  };
}

async function findExpense(
  prisma: PrismaService,
  boutiqueId: string,
  id: string,
): Promise<EditableRecord | null> {
  const row = await prisma.expense.findFirst({ where: { id, boutiqueId } });
  if (row === null) return null;
  return {
    updatedAt: row.updatedAt,
    values: {
      categoryId: row.categoryId,
      montant: Number(row.montant),
      moyen: row.moyen,
      date: row.date.toISOString().slice(0, 10),
      description: row.description,
      annulee: row.annuleeLe !== null,
    },
  };
}

async function findBoutique(
  prisma: PrismaService,
  boutiqueId: string,
): Promise<EditableRecord | null> {
  const row = await prisma.boutique.findUnique({ where: { id: boutiqueId } });
  if (row === null) return null;
  return {
    updatedAt: row.updatedAt,
    values: {
      nom: row.nom,
      adresse: row.adresse,
      telephone: row.telephone,
      plafondRemisePct: row.plafondRemisePct,
    },
  };
}
