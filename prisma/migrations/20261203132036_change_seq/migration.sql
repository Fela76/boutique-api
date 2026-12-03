-- O-02 : journal des changements pour `GET /sync/pull`.
-- Une séquence unique donne à chaque ligne copiée sur l'appareil sa position (`change_seq`) ;
-- un déclencheur la renouvelle à chaque modification, quel que soit le code qui écrit.
-- Aucune donnée n'est supprimée ni modifiée : les lignes existantes reçoivent chacune un numéro.

CREATE SEQUENCE IF NOT EXISTS "change_seq";

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass);

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass);

-- AlterTable
ALTER TABLE "product_packagings" ADD COLUMN     "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass);

-- AlterTable
ALTER TABLE "product_stock" ADD COLUMN     "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass);

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass);

-- AlterTable
ALTER TABLE "units" ADD COLUMN     "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass);

-- CreateIndex
CREATE INDEX "categories_boutique_id_change_seq_idx" ON "categories"("boutique_id", "change_seq");

-- CreateIndex
CREATE INDEX "customers_boutique_id_change_seq_idx" ON "customers"("boutique_id", "change_seq");

-- CreateIndex
CREATE INDEX "product_packagings_boutique_id_change_seq_idx" ON "product_packagings"("boutique_id", "change_seq");

-- CreateIndex
CREATE INDEX "product_stock_boutique_id_change_seq_idx" ON "product_stock"("boutique_id", "change_seq");

-- CreateIndex
CREATE INDEX "products_boutique_id_change_seq_idx" ON "products"("boutique_id", "change_seq");

-- CreateIndex
CREATE INDEX "units_boutique_id_change_seq_idx" ON "units"("boutique_id", "change_seq");

-- Une modification donne un nouveau numéro : l'appareil la recevra au prochain pull.
CREATE OR REPLACE FUNCTION "set_change_seq"() RETURNS trigger AS $$
BEGIN
  NEW."change_seq" := nextval('change_seq');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "units_change_seq" BEFORE UPDATE ON "units"
  FOR EACH ROW EXECUTE FUNCTION "set_change_seq"();
CREATE TRIGGER "categories_change_seq" BEFORE UPDATE ON "categories"
  FOR EACH ROW EXECUTE FUNCTION "set_change_seq"();
CREATE TRIGGER "products_change_seq" BEFORE UPDATE ON "products"
  FOR EACH ROW EXECUTE FUNCTION "set_change_seq"();
CREATE TRIGGER "product_packagings_change_seq" BEFORE UPDATE ON "product_packagings"
  FOR EACH ROW EXECUTE FUNCTION "set_change_seq"();
CREATE TRIGGER "product_stock_change_seq" BEFORE UPDATE ON "product_stock"
  FOR EACH ROW EXECUTE FUNCTION "set_change_seq"();
CREATE TRIGGER "customers_change_seq" BEFORE UPDATE ON "customers"
  FOR EACH ROW EXECUTE FUNCTION "set_change_seq"();
