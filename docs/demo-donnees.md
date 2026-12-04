# Données de démonstration (boutique de test)

À utiliser **uniquement sur une base locale de test**, jamais sur la vraie boutique.

## Ce que ça crée

3 fournisseurs, 6 clients, 28 produits avec leur image (dessins du web, `boutique-web/public/demo/produits/`), 3 achats reçus (donc du stock), 15 ventes (espèces, Orange Money, partagées, à crédit, avec remise) et 6 dépenses. Tout passe par l'API : le stock vient des réceptions, les ventes sont numérotées par le serveur.

## Étapes (rien n'a encore été lancé)

1. Base locale : `npm run base:demarrer` (depuis `boutik/`).
2. **Migration** : `npx prisma migrate deploy` ajoute la colonne `products.image_url` (fichier `prisma/migrations/20261204160000_product_image/`). Colonne facultative, aucune donnée existante n'est touchée.
3. `npm run seed` (boutique et administrateur), puis se connecter une fois dans l'application pour changer le mot de passe provisoire.
4. Lancer l'API (`npm run start:dev`), puis :

```
DEMO_IDENTIFIANT="..." DEMO_MOT_DE_PASSE="..." npm run demo:donnees
```

Le script refuse de tourner si la boutique contient déjà des produits, ou si l'adresse de l'API n'est pas locale.
