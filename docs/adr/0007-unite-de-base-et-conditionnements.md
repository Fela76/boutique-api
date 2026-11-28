# 0007 — Unité de base et conditionnements

**Statut** : accepté, 27/11/2026 (PRD : RG-13, RG-17, RG-21 ; remplace l'ancienne règle « une seule unité par produit »).

## Contexte

Le commerçant achète au carton, vend parfois au carton (prix de gros) et souvent à la pièce. Créer un second produit « carton » obligeait à gérer deux stocks pour la même marchandise.

## Décision

- Chaque produit a une **unité de base** (`units` : pièce, kg, litre…) qui porte son stock.
- Un produit peut avoir des **conditionnements** (`product_packagings` : Carton = 24, Pack = 6), chacun avec un prix de vente facultatif (prix de gros) et un code-barres facultatif.
- Toute quantité qui touche le stock est convertie en unité de base avant d'être écrite : `stock_movements.quantite`, `sale_items.quantite`, `purchase_items.quantite`. La quantité saisie et le libellé du conditionnement sont gardés à côté pour le reçu et l'historique.
- Un conditionnement contient un nombre **entier** d'unités, supérieur à 1 (contrainte CHECK).
- Le calcul vit dans `src/modules/products/packaging.ts` et doit rester identique côté web.

## Conséquences

- Un seul stock par marchandise ; « 34 pcs = 2 cartons + 10 pcs » se calcule à l'affichage.
- Scanner le code d'un carton ajoute un carton au panier.
- Le prix demi-gros (un troisième prix) reste hors V1, mais s'ajoutera comme un conditionnement de plus.
