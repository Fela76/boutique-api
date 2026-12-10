# 0008 — Réceptions partielles et coût de revient

**Statut** : accepté, 27/11/2026 (PRD : RG-06, RG-14, RG-22, RG-23 ; ACH-03, ACH-06).

## Contexte

Une commande arrive souvent en plusieurs fois, et le transport pèse sur le prix réel de la marchandise. Le commerçant veut connaître sa vraie marge et la vraie valeur de son stock.

## Décision

- Un achat (`purchases`) décrit ce qui est commandé ; chaque arrivée est une **réception** (`purchase_receptions` + `purchase_reception_items`). Le stock n'augmente qu'à la réception, de la quantité reçue (RG-14). `purchase_items.quantite_recue` ne dépasse jamais `quantite` (contrainte CHECK).
- Les **frais** (transport, manutention) se saisissent sur la réception et se répartissent sur ses lignes au prorata de leur valeur, au franc près (`src/modules/purchases/cost-allocation.ts`).
- **Coût de revient** d'une unité = coût d'achat + part des frais. `products.cout_revient` prend la valeur de la dernière réception ; chaque mouvement garde son `cout_unitaire`.
- Le fournisseur est facultatif partout (RG-23) : un achat non soldé sans fournisseur est accepté, l'interface avertit seulement.

## Complément (10/12/2026)

- Tant qu'un produit n'a **aucune réception**, son coût de revient est le prix d'achat saisi sur sa fiche : le stock présent avant l'application n'est plus compté à coût nul.
- Un achat dont la marchandise est déjà là se reçoit **à sa création** (`reception` dans `POST /purchases`), dans la même transaction.
- Le fournisseur d'un achat devient le fournisseur habituel des produits achetés.

## Conséquences

- Marge et valeur du stock reposent sur le coût réel, pas sur le prix d'achat saisi.
- Pas de suivi par lot (premier entré, premier sorti) en V1 : la date de péremption est gardée sur chaque ligne reçue et sert à l'alerte « bientôt périmé ».
- Les frais de réception ne sont pas des dépenses : ils ne doivent pas être saisis deux fois.
