/**
 * Amorçage : crée la boutique, ses unités et catégories par défaut, et son
 * premier administrateur, une seule fois. Le profil de la boutique (unités,
 * catégories de produits et de dépenses, seuil d'alerte) vient de SEED_PROFIL :
 * GENERAL (par défaut) ou ELECTRONIQUE (ADR 0013).
 * Les valeurs viennent de l'environnement (SEED_*) : rien en dur.
 *
 *   npm run seed
 *
 * Le mot de passe est provisoire : il devra être changé à la première
 * connexion.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  checkIdentifiant,
  normalizeIdentifiant,
} from '../src/common/validation/identifiant';
import { parseShopProfile } from './default-data';
import { createShopWithProfile } from './seed-shop';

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
    // Même forme que celle qu'on enregistre et que l'API cherche à la connexion
    // (minuscules, téléphone canonique) : « Admin » devient « admin ».
    const typed = required('SEED_ADMIN_IDENTIFIANT');
    const normalized = normalizeIdentifiant(typed);
    if (
      typeof normalized !== 'string' ||
      checkIdentifiant(normalized) !== null
    ) {
      throw new Error(
        `SEED_ADMIN_IDENTIFIANT « ${typed} » est invalide : 3 à 32 caractères a-z 0-9 . _ - ou un téléphone.`,
      );
    }
    const identifiant = normalized;
    if (identifiant !== typed) {
      console.warn(`Identifiant enregistré sous la forme « ${identifiant} ».`);
    }
    const profil = parseShopProfile(process.env['SEED_PROFIL']);

    const existing = await prisma.user.findUnique({ where: { identifiant } });
    if (existing !== null) {
      console.warn(`Le compte ${identifiant} existe déjà : rien à faire.`);
      return;
    }
    const boutique = await createShopWithProfile(prisma, {
      nom: required('SEED_BOUTIQUE_NOM'),
      profil,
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
      `Boutique « ${boutique.nom} » (profil ${profil}) et administrateur ${identifiant} créés.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
