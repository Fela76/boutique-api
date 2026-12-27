-- Profils de boutique (ADR 0013) : migration additive uniquement.
-- Aucune colonne ni table supprimée ou renommée ; l'existant reste GENERAL, avec ordre 0
-- (donc le même tri par nom qu'avant).

-- CreateEnum
CREATE TYPE "ProfilBoutique" AS ENUM ('GENERAL', 'ELECTRONIQUE');

-- AlterTable
ALTER TABLE "boutiques" ADD COLUMN     "profil" "ProfilBoutique" NOT NULL DEFAULT 'GENERAL';

-- AlterTable
ALTER TABLE "units" ADD COLUMN     "ordre" INTEGER NOT NULL DEFAULT 0;
