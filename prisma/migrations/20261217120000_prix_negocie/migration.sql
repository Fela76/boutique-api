-- Prix négocié à la vente (RG-26). Ne supprime ni ne modifie aucune donnée existante.
ALTER TABLE "products" ALTER COLUMN "prix_vente" DROP NOT NULL;
ALTER TABLE "products" ADD COLUMN "prix_min" BIGINT;
ALTER TABLE "products" ADD CONSTRAINT "products_prix_min_check" CHECK ("prix_min" IS NULL OR "prix_min" >= 0);

ALTER TABLE "product_packagings" ADD COLUMN "prix_min" BIGINT;
ALTER TABLE "product_packagings" ADD CONSTRAINT "product_packagings_prix_min_check" CHECK ("prix_min" IS NULL OR "prix_min" >= 0);

ALTER TABLE "sale_items" ADD COLUMN "prix_indicatif" BIGINT;

ALTER TABLE "product_price_history" ALTER COLUMN "prix_vente" DROP NOT NULL;
