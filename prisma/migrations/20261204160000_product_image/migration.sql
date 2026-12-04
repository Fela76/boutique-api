-- Image facultative d'un produit (chemin ou adresse). Colonne nullable : aucune donnée existante n'est touchée.
ALTER TABLE "products" ADD COLUMN "image_url" TEXT;
