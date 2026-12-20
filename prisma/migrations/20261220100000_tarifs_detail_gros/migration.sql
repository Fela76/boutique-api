-- Tarifs détail et gros. Ne supprime ni ne modifie aucune donnée existante :
-- le prix et le minimum actuels deviennent le tarif détail, le gros est vide (= prix détail).
CREATE TYPE "Tarif" AS ENUM ('DETAIL', 'GROS');

ALTER TABLE "products" ADD COLUMN "prix_gros" BIGINT;
ALTER TABLE "products" ADD COLUMN "prix_min_gros" BIGINT;
ALTER TABLE "products" ADD CONSTRAINT "products_prix_gros_check" CHECK ("prix_gros" IS NULL OR "prix_gros" >= 0);
ALTER TABLE "products" ADD CONSTRAINT "products_prix_min_gros_check" CHECK ("prix_min_gros" IS NULL OR "prix_min_gros" >= 0);

ALTER TABLE "product_packagings" ADD COLUMN "prix_gros" BIGINT;
ALTER TABLE "product_packagings" ADD COLUMN "prix_min_gros" BIGINT;
ALTER TABLE "product_packagings" ADD CONSTRAINT "product_packagings_prix_gros_check" CHECK ("prix_gros" IS NULL OR "prix_gros" >= 0);
ALTER TABLE "product_packagings" ADD CONSTRAINT "product_packagings_prix_min_gros_check" CHECK ("prix_min_gros" IS NULL OR "prix_min_gros" >= 0);

-- Vide pour les ventes antérieures : « non classé » dans les rapports.
ALTER TABLE "sale_items" ADD COLUMN "tarif" "Tarif";
