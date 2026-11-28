# 0004 — Stock calculé par mouvements

**Statut** : accepté, 23/11/2026 (PRD : RG-02, RG-03).

## Décision

Le stock d'un produit est la somme de `stock_movements` (vente, annulation, réception, sortie, correction, inventaire, annulation de mouvement). Il n'est jamais écrit directement. `product_stock` garde le total, mis à jour dans la même transaction que chaque mouvement.

## Conséquences

- Deux ventes hors ligne sur le même produit s'additionnent sans conflit.
- Toute correction est tracée ; rien n'est effacé.
- Un écart entre `product_stock` et la somme des mouvements est détectable par une requête de contrôle.
