-- Ajout rapide (ADR 0011) : migration additive uniquement.
-- Aucune colonne ni table supprimée ou renommée ; l'existant garde ses valeurs (cout_connu = vrai).

-- AlterEnum
ALTER TYPE "StockMovementType" ADD VALUE 'ENTREE';
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.
ALTER TYPE "StockReason" ADD VALUE 'STOCK_DE_DEPART';
ALTER TYPE "StockReason" ADD VALUE 'ARRIVAGE';
-- AlterTable
ALTER TABLE "boutiques" ADD COLUMN     "seuil_par_defaut" DECIMAL(12,3) NOT NULL DEFAULT 0;
-- AlterTable
ALTER TABLE "products" ADD COLUMN     "a_completer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cout_connu" BOOLEAN NOT NULL DEFAULT true;
-- AlterTable
ALTER TABLE "sale_items" ADD COLUMN     "cout_connu" BOOLEAN NOT NULL DEFAULT true;
-- AlterTable
ALTER TABLE "purchases" ADD COLUMN     "origine" TEXT;
