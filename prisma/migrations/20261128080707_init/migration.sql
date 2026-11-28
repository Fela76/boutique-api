-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'VENDEUR');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('VENTE', 'ANNULATION_VENTE', 'RECEPTION', 'SORTIE', 'CORRECTION', 'INVENTAIRE', 'ANNULATION_MOUVEMENT');

-- CreateEnum
CREATE TYPE "StockReason" AS ENUM ('PRODUIT_ENDOMMAGE', 'DATE_DEPASSEE', 'PRODUIT_MANQUANT', 'CONSOMMATION_BOUTIQUE', 'RETOUR_FOURNISSEUR', 'ERREUR_SAISIE', 'COMPTAGE', 'AUTRE');

-- CreateEnum
CREATE TYPE "InventoryStatus" AS ENUM ('EN_COURS', 'VALIDE', 'ABANDONNE');

-- CreateEnum
CREATE TYPE "ReceptionStatus" AS ENUM ('EN_ATTENTE', 'PARTIEL', 'RECU');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('VALIDEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('ESPECES', 'ORANGE_MONEY', 'MTN_MOMO');

-- CreateEnum
CREATE TYPE "SyncOperationStatus" AS ENUM ('APPLIQUEE', 'A_VERIFIER', 'REJETEE');

-- CreateEnum
CREATE TYPE "AnomalyType" AS ENUM ('STOCK_NEGATIF', 'PRIX_DIFFERENT', 'PRODUIT_DESACTIVE', 'DETTE_NEGATIVE', 'CODE_BARRES_EN_DOUBLE', 'MODIFICATION_CONCURRENTE', 'TELEPHONE_EN_DOUBLE', 'HORLOGE_DECALEE');

-- CreateTable
CREATE TABLE "boutiques" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "adresse" TEXT,
    "telephone" TEXT,
    "logo_url" TEXT,
    "message_recu" TEXT,
    "plafond_remise_pct" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "boutiques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "identifiant" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "doit_changer_mdp" BOOLEAN NOT NULL DEFAULT false,
    "echecs_connexion" INTEGER NOT NULL DEFAULT 0,
    "bloque_jusqua" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "revoque_le" TIMESTAMP(3),
    "dernier_sync_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "refresh_hash" TEXT NOT NULL,
    "expire_at" TIMESTAMP(3) NOT NULL,
    "revoque_at" TIMESTAMP(3),
    "dernier_usage_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "decimale" BOOLEAN NOT NULL DEFAULT false,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "category_id" UUID,
    "unit_id" UUID NOT NULL,
    "supplier_id" UUID,
    "nom" TEXT NOT NULL,
    "prix_vente" BIGINT NOT NULL,
    "prix_achat" BIGINT NOT NULL DEFAULT 0,
    "cout_revient" BIGINT NOT NULL DEFAULT 0,
    "seuil_alerte" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "date_peremption" DATE,
    "code_barres" TEXT,
    "code_interne" BOOLEAN NOT NULL DEFAULT false,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_packagings" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "quantite_base" DECIMAL(12,3) NOT NULL,
    "prix_vente" BIGINT,
    "code_barres" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_packagings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_price_history" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "packaging_id" UUID,
    "prix_vente" BIGINT NOT NULL,
    "prix_achat" BIGINT NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "quantite" DECIMAL(12,3) NOT NULL,
    "stock_avant" DECIMAL(12,3) NOT NULL,
    "stock_apres" DECIMAL(12,3) NOT NULL,
    "cout_unitaire" BIGINT NOT NULL DEFAULT 0,
    "motif" "StockReason",
    "precision" TEXT,
    "ref_type" TEXT,
    "ref_id" UUID,
    "annule_mouvement_id" UUID,
    "supplier_id" UUID,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_stock" (
    "product_id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "quantite" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_stock_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "inventories" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "numero" TEXT NOT NULL,
    "statut" "InventoryStatus" NOT NULL DEFAULT 'EN_COURS',
    "note" TEXT,
    "cree_par_id" UUID NOT NULL,
    "valide_par_id" UUID,
    "valide_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "inventory_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantite_theorique" DECIMAL(12,3),
    "quantite_comptee" DECIMAL(12,3) NOT NULL,
    "ecart" DECIMAL(12,3),
    "valeur_ecart" BIGINT,
    "compte_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "telephone" TEXT,
    "quartier" TEXT,
    "adresse" TEXT,
    "observations" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "numero" TEXT NOT NULL,
    "device_id" UUID,
    "user_id" UUID NOT NULL,
    "customer_id" UUID,
    "statut" "SaleStatus" NOT NULL DEFAULT 'VALIDEE',
    "sous_total" BIGINT NOT NULL,
    "remise" BIGINT NOT NULL DEFAULT 0,
    "total" BIGINT NOT NULL,
    "montant_regle" BIGINT NOT NULL,
    "monnaie_rendue" BIGINT NOT NULL DEFAULT 0,
    "reste_du" BIGINT NOT NULL DEFAULT 0,
    "annulee_le" TIMESTAMP(3),
    "annulee_par_id" UUID,
    "motif_annulation" TEXT,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "packaging_id" UUID,
    "nom_produit" TEXT NOT NULL,
    "libelle_conditionnement" TEXT NOT NULL,
    "quantite_saisie" DECIMAL(12,3) NOT NULL,
    "quantite" DECIMAL(12,3) NOT NULL,
    "prix_unitaire_saisi" BIGINT NOT NULL,
    "cout_unitaire" BIGINT NOT NULL,
    "total_ligne" BIGINT NOT NULL,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_payments" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "moyen" "PaymentMethod" NOT NULL,
    "montant" BIGINT NOT NULL,
    "reference" TEXT,

    CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_payments" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "montant" BIGINT NOT NULL,
    "moyen" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "contact" TEXT,
    "telephone" TEXT,
    "quartier" TEXT,
    "adresse" TEXT,
    "email" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "numero" TEXT NOT NULL,
    "supplier_id" UUID,
    "fournisseur_libre" TEXT,
    "date" DATE NOT NULL,
    "total_marchandise" BIGINT NOT NULL,
    "statut_reception" "ReceptionStatus" NOT NULL DEFAULT 'EN_ATTENTE',
    "notes" TEXT,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_items" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "packaging_id" UUID,
    "nb_conditionnements" DECIMAL(12,3) NOT NULL,
    "quantite_base_par_cond" DECIMAL(12,3) NOT NULL,
    "quantite" DECIMAL(12,3) NOT NULL,
    "quantite_recue" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "cout_total" BIGINT NOT NULL,
    "cout_unitaire" BIGINT NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_receptions" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "frais" BIGINT NOT NULL DEFAULT 0,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_receptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_reception_items" (
    "id" UUID NOT NULL,
    "reception_id" UUID NOT NULL,
    "purchase_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantite" DECIMAL(12,3) NOT NULL,
    "date_peremption" DATE,
    "cout_revient_unitaire" BIGINT NOT NULL,

    CONSTRAINT "purchase_reception_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "supplier_id" UUID,
    "purchase_id" UUID,
    "montant" BIGINT NOT NULL,
    "moyen" "PaymentMethod" NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "montant" BIGINT NOT NULL,
    "moyen" "PaymentMethod" NOT NULL,
    "date" DATE NOT NULL,
    "description" TEXT,
    "annulee_le" TIMESTAMP(3),
    "annulee_par_id" UUID,
    "motif_annulation" TEXT,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_operations" (
    "op_id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "statut" "SyncOperationStatus" NOT NULL,
    "erreur" TEXT,
    "resultat" JSONB,
    "recu_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_operations_pkey" PRIMARY KEY ("op_id")
);

-- CreateTable
CREATE TABLE "anomalies" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "type" "AnomalyType" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "resolu" BOOLEAN NOT NULL DEFAULT false,
    "resolu_par_id" UUID,
    "resolu_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anomalies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "user_id" UUID,
    "device_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "avant" JSONB,
    "apres" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_identifiant_key" ON "users"("identifiant");

-- CreateIndex
CREATE INDEX "users_boutique_id_idx" ON "users"("boutique_id");

-- CreateIndex
CREATE UNIQUE INDEX "devices_boutique_id_code_key" ON "devices"("boutique_id", "code");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "units_boutique_id_code_key" ON "units"("boutique_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "categories_boutique_id_nom_key" ON "categories"("boutique_id", "nom");

-- CreateIndex
CREATE INDEX "products_boutique_id_code_barres_idx" ON "products"("boutique_id", "code_barres");

-- CreateIndex
CREATE INDEX "products_boutique_id_nom_idx" ON "products"("boutique_id", "nom");

-- CreateIndex
CREATE INDEX "product_packagings_boutique_id_code_barres_idx" ON "product_packagings"("boutique_id", "code_barres");

-- CreateIndex
CREATE UNIQUE INDEX "product_packagings_product_id_nom_key" ON "product_packagings"("product_id", "nom");

-- CreateIndex
CREATE INDEX "product_price_history_product_id_idx" ON "product_price_history"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_annule_mouvement_id_key" ON "stock_movements"("annule_mouvement_id");

-- CreateIndex
CREATE INDEX "stock_movements_boutique_id_product_id_occurred_at_idx" ON "stock_movements"("boutique_id", "product_id", "occurred_at");

-- CreateIndex
CREATE INDEX "stock_movements_boutique_id_occurred_at_idx" ON "stock_movements"("boutique_id", "occurred_at");

-- CreateIndex
CREATE INDEX "stock_movements_ref_type_ref_id_idx" ON "stock_movements"("ref_type", "ref_id");

-- CreateIndex
CREATE INDEX "product_stock_boutique_id_idx" ON "product_stock"("boutique_id");

-- CreateIndex
CREATE INDEX "inventories_boutique_id_statut_idx" ON "inventories"("boutique_id", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "inventories_boutique_id_numero_key" ON "inventories"("boutique_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_inventory_id_product_id_key" ON "inventory_items"("inventory_id", "product_id");

-- CreateIndex
CREATE INDEX "customers_boutique_id_telephone_idx" ON "customers"("boutique_id", "telephone");

-- CreateIndex
CREATE INDEX "sales_boutique_id_occurred_at_idx" ON "sales"("boutique_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "sales_boutique_id_numero_key" ON "sales"("boutique_id", "numero");

-- CreateIndex
CREATE INDEX "sale_items_sale_id_idx" ON "sale_items"("sale_id");

-- CreateIndex
CREATE INDEX "sale_items_product_id_idx" ON "sale_items"("product_id");

-- CreateIndex
CREATE INDEX "sale_payments_sale_id_idx" ON "sale_payments"("sale_id");

-- CreateIndex
CREATE INDEX "customer_payments_boutique_id_customer_id_idx" ON "customer_payments"("boutique_id", "customer_id");

-- CreateIndex
CREATE INDEX "suppliers_boutique_id_idx" ON "suppliers"("boutique_id");

-- CreateIndex
CREATE INDEX "purchases_boutique_id_date_idx" ON "purchases"("boutique_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_boutique_id_numero_key" ON "purchases"("boutique_id", "numero");

-- CreateIndex
CREATE INDEX "purchase_items_purchase_id_idx" ON "purchase_items"("purchase_id");

-- CreateIndex
CREATE INDEX "purchase_receptions_boutique_id_purchase_id_idx" ON "purchase_receptions"("boutique_id", "purchase_id");

-- CreateIndex
CREATE INDEX "purchase_reception_items_reception_id_idx" ON "purchase_reception_items"("reception_id");

-- CreateIndex
CREATE INDEX "purchase_reception_items_product_id_date_peremption_idx" ON "purchase_reception_items"("product_id", "date_peremption");

-- CreateIndex
CREATE INDEX "supplier_payments_boutique_id_supplier_id_idx" ON "supplier_payments"("boutique_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_boutique_id_nom_key" ON "expense_categories"("boutique_id", "nom");

-- CreateIndex
CREATE INDEX "expenses_boutique_id_date_idx" ON "expenses"("boutique_id", "date");

-- CreateIndex
CREATE INDEX "sync_operations_boutique_id_device_id_idx" ON "sync_operations"("boutique_id", "device_id");

-- CreateIndex
CREATE INDEX "anomalies_boutique_id_resolu_idx" ON "anomalies"("boutique_id", "resolu");

-- CreateIndex
CREATE INDEX "audit_logs_boutique_id_created_at_idx" ON "audit_logs"("boutique_id", "created_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_packagings" ADD CONSTRAINT "product_packagings_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_price_history" ADD CONSTRAINT "product_price_history_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_annule_mouvement_id_fkey" FOREIGN KEY ("annule_mouvement_id") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_stock" ADD CONSTRAINT "product_stock_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_inventory_id_fkey" FOREIGN KEY ("inventory_id") REFERENCES "inventories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "product_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_packaging_id_fkey" FOREIGN KEY ("packaging_id") REFERENCES "product_packagings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_receptions" ADD CONSTRAINT "purchase_receptions_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reception_items" ADD CONSTRAINT "purchase_reception_items_reception_id_fkey" FOREIGN KEY ("reception_id") REFERENCES "purchase_receptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reception_items" ADD CONSTRAINT "purchase_reception_items_purchase_item_id_fkey" FOREIGN KEY ("purchase_item_id") REFERENCES "purchase_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_reception_items" ADD CONSTRAINT "purchase_reception_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes que Prisma ne sait pas déclarer.
--
-- À ajouter À LA FIN de la première migration :
--   npx prisma migrate dev --create-only --name init
--   (copier ce fichier à la fin de prisma/migrations/<date>_init/migration.sql)
--   npx prisma migrate dev
--
-- Voir la tâche F-01 de docs/roadmap.md.

-- RG-15 : un code-barres n'appartient qu'à un produit actif de la boutique,
-- qu'il soit sur le produit ou sur un de ses conditionnements.
CREATE UNIQUE INDEX "products_code_barres_actif_unique"
  ON "products" ("boutique_id", "code_barres")
  WHERE "actif" AND "code_barres" IS NOT NULL;

CREATE UNIQUE INDEX "product_packagings_code_barres_actif_unique"
  ON "product_packagings" ("boutique_id", "code_barres")
  WHERE "actif" AND "code_barres" IS NOT NULL;

-- RG-21 : un conditionnement contient un nombre entier d'unités, > 1.
ALTER TABLE "product_packagings"
  ADD CONSTRAINT "product_packagings_quantite_base_check"
  CHECK ("quantite_base" > 1 AND "quantite_base" = trunc("quantite_base"));

-- RG-14 : on ne reçoit jamais plus que ce qui a été commandé.
ALTER TABLE "purchase_items"
  ADD CONSTRAINT "purchase_items_quantite_recue_check"
  CHECK ("quantite_recue" >= 0 AND "quantite_recue" <= "quantite");

-- RG-24 : « Autre » exige une précision.
ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_precision_autre_check"
  CHECK ("motif" IS DISTINCT FROM 'AUTRE' OR length(trim("precision")) > 0);

-- STK-06 : une seule session d'inventaire en cours par boutique.
CREATE UNIQUE INDEX "inventories_une_en_cours"
  ON "inventories" ("boutique_id")
  WHERE "statut" = 'EN_COURS';
