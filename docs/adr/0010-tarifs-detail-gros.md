# ADR 0010 — Tarifs détail et gros

Statut : accepté

## Contexte

Le client vend un même produit, ou un même carton/paquet, au détail ou en gros. Chaque vente reste négociée (RG-26) : le prix de la ligne est toujours saisi. Il faut seulement un repère et un plancher par tarif.

## Décision

- Produit et conditionnement gardent `prixVente` (conseillé) et `prixMin` : ce sont le **tarif DÉTAIL**. Rien n'est supprimé ni renommé.
- Ils gagnent `prixMinGros` (plancher gros), facultatif. Il n'y a **pas de prix conseillé gros** : chaque vente se négocie, la fiche ne demande que les deux planchers (le prix conseillé détail `prixVente` existe toujours côté API mais n'est plus saisi dans la fiche).
- La ligne de vente porte `tarif` (`DETAIL` ou `GROS`, nul pour les ventes anciennes = « Non classé » dans les rapports). Une ligne sans `tarif` (ancienne PWA, file d'attente) vaut `DETAIL`.
- Prix proposé d'un conditionnement : son `prixVente`, sinon celui de la pièce × quantité de base ; le même aux deux tarifs.
- Plancher au tarif T : le minimum de T du conditionnement, sinon son minimum détail, sinon celui de la pièce (à T, puis détail) × quantité de base.
- Minimum gros vide : le minimum détail s'applique.
- Le calcul est dans `sales/sale-price.ts`, copié à l'identique dans `boutique-web/src/lib/domain/sale-price.ts`.
- Le coût ne change pas : l'alerte « Vente à perte » reste réservée à l'admin (SYN-04) ; le vendeur reçoit les prix et minimums des deux tarifs, jamais le coût.
- Hors ligne : une vente sous le minimum de son tarif devient `A_VERIFIER` (anomalie `PRIX_DIFFERENT`, message « de gros » si gros).

## Conséquences

- Migration additive `20261220100000_tarifs_detail_gros` (2 colonnes, 1 colonne de ligne de vente, 1 enum), sans reprise de données.
- L'import accepte « Prix minimum gros ».
- Le panier, le reçu et les rapports détail/gros suivent (tâche B).
