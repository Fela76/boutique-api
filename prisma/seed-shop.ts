/**
 * Crée une boutique avec les données de son profil (ADR 0013) : unités (dans l'ordre du profil),
 * catégories de produits et de dépenses, seuil d'alerte par défaut. Partagé par le seed et, demain,
 * par l'inscription d'une boutique (SaaS) ; testé en e2e.
 */
import { randomUUID } from 'node:crypto';
import type { Boutique, PrismaClient } from '@prisma/client';
import { SHOP_PROFILE_DATA, type ShopProfile } from './default-data';

export async function createShopWithProfile(
  prisma: PrismaClient,
  input: { nom: string; profil: ShopProfile },
): Promise<Boutique> {
  const data = SHOP_PROFILE_DATA[input.profil];
  const boutique = await prisma.boutique.create({
    data: {
      nom: input.nom,
      profil: input.profil,
      seuilParDefaut: data.defaultThreshold,
    },
  });
  await prisma.unit.createMany({
    data: data.units.map((unit, index) => ({
      id: randomUUID(),
      boutiqueId: boutique.id,
      ...unit,
      ordre: data.orderedUnits ? index + 1 : 0,
    })),
  });
  await prisma.category.createMany({
    data: data.productCategories.map((nom) => ({
      id: randomUUID(),
      boutiqueId: boutique.id,
      nom,
    })),
  });
  await prisma.expenseCategory.createMany({
    data: data.expenseCategories.map((nom) => ({
      id: randomUUID(),
      boutiqueId: boutique.id,
      nom,
    })),
  });
  return boutique;
}
