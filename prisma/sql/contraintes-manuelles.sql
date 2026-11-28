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
