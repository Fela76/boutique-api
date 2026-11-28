/**
 * Amorçage : crée la boutique, ses unités et catégories de dépenses par
 * défaut, et son premier administrateur, une seule fois.
 * Les valeurs viennent de l'environnement (SEED_*) : rien en dur.
 *
 *   npm run seed
 *
 * Le mot de passe est provisoire : il devra être changé à la première
 * connexion.
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_UNITS,
} from './default-data';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (value === undefined || value === '') {
    throw new Error(
      `${name} est obligatoire pour le seed (voir .env.example).`,
    );
  }
  return value;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const identifiant = required('SEED_ADMIN_IDENTIFIANT');

    const existing = await prisma.user.findUnique({ where: { identifiant } });
    if (existing !== null) {
      console.warn(`Le compte ${identifiant} existe déjà : rien à faire.`);
      return;
    }
    const boutique = await prisma.boutique.create({
      data: { nom: required('SEED_BOUTIQUE_NOM') },
    });
    await prisma.unit.createMany({
      data: DEFAULT_UNITS.map((unit) => ({
        id: randomUUID(),
        boutiqueId: boutique.id,
        ...unit,
      })),
    });
    await prisma.category.createMany({
      data: DEFAULT_PRODUCT_CATEGORIES.map((nom) => ({
        id: randomUUID(),
        boutiqueId: boutique.id,
        nom,
      })),
    });
    await prisma.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((nom) => ({
        id: randomUUID(),
        boutiqueId: boutique.id,
        nom,
      })),
    });
    await prisma.user.create({
      data: {
        boutiqueId: boutique.id,
        nom: required('SEED_ADMIN_NOM'),
        identifiant,
        passwordHash: await bcrypt.hash(
          required('SEED_ADMIN_MOT_DE_PASSE'),
          12,
        ),
        role: 'ADMIN',
        doitChangerMdp: true,
      },
    });
    console.warn(
      `Boutique « ${boutique.nom} » et administrateur ${identifiant} créés.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
