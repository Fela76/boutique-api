# 0013 — Profils de boutique et suggestions de noms

**Statut** : accepté, 26/12/2026 (PRD : PRF-01 à PRF-05).

## Contexte

Les données de départ d'une boutique (15 unités, 6 catégories de produits, 8 catégories de dépenses) sont celles d'une alimentation générale. Le premier client vend de l'électronique et de l'électroménager : il lui faut d'autres unités (paire, kit, rouleau…), d'autres catégories (Téléphones, Audio, Énergie et solaire…), d'autres dépenses (groupe électrogène, douane…), et il a beaucoup de marchandise à saisir. Une inscription SaaS créera plus tard d'autres boutiques : la liste de départ ne doit plus être unique.

## Décision

1. **Des profils, une seule source de vérité** : `prisma/default-data.ts` décrit deux profils, `GENERAL` (les listes d'avant, strictement inchangées) et `ELECTRONIQUE`. `createShopWithProfile` (`prisma/seed-shop.ts`) crée la boutique avec les unités, catégories, dépenses et le seuil d'alerte par défaut du profil ; le seed s'en sert aujourd'hui, l'inscription s'en servira demain.
2. **Le seed choisit le profil** avec `SEED_PROFIL` (`GENERAL` ou `ELECTRONIQUE`). Sans valeur : `GENERAL`. Une valeur inconnue arrête le seed (mieux vaut ne rien créer que créer la mauvaise boutique). Pour le client : `ELECTRONIQUE`.
3. **Deux colonnes additives** (migration `20261226120000_profil_boutique`, aucune donnée existante touchée) : `boutiques.profil` (énumération `ProfilBoutique`, `GENERAL` par défaut) et `units.ordre` (entier, 0 par défaut).
4. **`profil` est renvoyé** par `GET /boutique` et par `GET /sync/pull` (réglages de la boutique), donc copié sur l'appareil : le web sait, même hors ligne, s'il doit proposer des suggestions. Il n'est **pas modifiable** depuis l'interface en V1.
5. **Ordre des unités** : `units.ordre` (1, 2, 3…). Les unités sont triées par `ordre` puis par nom ; à 0 partout (profil `GENERAL`, boutiques existantes), le tri reste celui par nom d'avant. Une unité créée plus tard dans une boutique qui a un ordre se met à la suite ; sinon elle reste à 0. `ordre` est exposé par `GET /units` et par la synchronisation. Pour `ELECTRONIQUE`, l'ordre est celui des puces « Vendu par » de l'ajout rapide : pièce, paire, lot, boîte, paquet, carton, mètre, rouleau, kit, set, douzaine.
6. **Un profil ne fait que créer des données de départ** : le patron peut ensuite tout renommer, désactiver ou compléter, comme avant. Toutes les valeurs d'un profil respectent les règles de saisie (ADR 0012) : un test le vérifie.
7. **Suggestions de noms (web)** : pour `ELECTRONIQUE` seulement, le champ « Nom » de l'ajout rapide, de la création pendant une vente et de la série « plusieurs produits à la suite » propose des noms. Ce sont des **suggestions de saisie**, pas des produits : un fichier local d'articles courants avec leur catégorie (aucun prix, aucun stock). Aucun appel réseau, donc utilisable hors ligne. Voir `boutique-web/docs/adr/0013-profils-de-boutique-et-suggestions.md`.

## Conséquences

- Ajouter un profil = ajouter une entrée dans `SHOP_PROFILE_DATA` et une valeur à l'énumération `ProfilBoutique` (petite migration), plus ses suggestions côté web.
- Une boutique déjà créée reste `GENERAL` : aucune migration de données. Les boutiques de test sont effacées avant la livraison, celle du client est créée par le seed avec le bon profil.
- Le profil `GENERAL` n'est pas touché : mêmes unités, mêmes catégories, même ordre affiché ; l'ajout rapide ne propose aucune suggestion.
