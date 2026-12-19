-- AlterTable
ALTER TABLE "boutiques" ADD COLUMN     "email" TEXT,
ADD COLUMN     "moyens_paiement" "PaymentMethod"[] DEFAULT ARRAY['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO']::"PaymentMethod"[],
ADD COLUMN     "nif" TEXT,
ADD COLUMN     "numero_marchand" TEXT,
ADD COLUMN     "quartier" TEXT,
ADD COLUMN     "rccm" TEXT,
ADD COLUMN     "recu_affiche_adresse" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "recu_affiche_legal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recu_affiche_logo" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "recu_affiche_qr" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "recu_affiche_telephones" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "recu_largeur_mm" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN     "slogan" TEXT,
ADD COLUMN     "telephone_2" TEXT,
ADD COLUMN     "ville" TEXT,
ADD COLUMN     "whatsapp" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "photo_url" TEXT,
ADD COLUMN     "telephone" TEXT;

