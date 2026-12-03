# Liste de contrôle avant l'ouverture

Cochez chaque ligne **avant** que la boutique n'utilise Boutik pour de vrai.

## Technique

- [ ] L'adresse `https://<domaine>/api/health` répond.
- [ ] Les migrations sont appliquées sur la base Neon.
- [ ] Le compte administrateur existe et son mot de passe provisoire a été changé.
- [ ] `JWT_ACCESS_SECRET` est long et unique ; `SWAGGER_ENABLED=false`.
- [ ] Une sauvegarde chiffrée a été faite **et restaurée** dans une base de test.
- [ ] La phrase secrète des sauvegardes est rangée dans un coffre (pas seulement sur le serveur).
- [ ] La sauvegarde quotidienne est planifiée.

## Appareils

- [ ] L'application est installée sur l'écran d'accueil de chaque téléphone ou tablette.
- [ ] Chaque appareil a été ouvert une fois **avec Internet**, puis relancé **sans Internet** : l'écran de vente s'ouvre.
- [ ] Le scan d'un code-barres fonctionne (caméra autorisée).
- [ ] Une vente faite sans Internet part toute seule dès que le réseau revient.

## Données de départ

- [ ] Unités, catégories et fournisseurs principaux créés.
- [ ] Produits saisis avec prix de vente, prix d'achat et code-barres.
- [ ] Stock de départ compté et saisi (inventaire).
- [ ] Clients à crédit et dettes de départ saisis.
- [ ] Un compte par vendeur, avec un mot de passe provisoire remis en main propre.

## Essai en boutique (une demi-journée)

- [ ] 5 ventes d'essai (espèces, Orange Money, MTN MoMo, à crédit, avec remise) : les totaux sont justes.
- [ ] Une vente annulée par l'administrateur : le stock revient.
- [ ] Un produit reçu par un achat : le stock monte.
- [ ] Le tableau de bord du soir correspond à la caisse comptée.
- [ ] Les ventes d'essai sont annulées (motif « essai ») avant l'ouverture.

## Le jour J

- [ ] Le commerçant sait où appeler en cas de panne.
- [ ] Les deux guides de formation sont imprimés ou sur chaque téléphone.
- [ ] Prévoir un cahier papier de secours pour la première semaine.
