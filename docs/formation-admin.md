# Guide de l'administrateur

## Chaque jour

1. **Le matin** : ouvrez l'écran d'accueil. Regardez « À surveiller » (stock bas, anomalies, dettes).
2. **Pendant la journée** : vérifiez que le voyant de connexion est vert sur la caisse.
3. **Le soir** : comparez l'argent encaissé du tableau de bord avec la caisse comptée (espèces, Orange Money, MTN MoMo).

## Produits et stock

- **Créer un produit** : nom, unité, prix de vente, prix d'achat, code-barres (ou code interne généré), seuil d'alerte. Ajoutez un conditionnement (ex. Carton = 24 pièces) si besoin.
- **Recevoir de la marchandise** : écran Achats → créer, puis **Recevoir**. Le stock monte de la quantité reçue ; les frais s'ajoutent au coût de revient.
- **Sorties et corrections** : toujours avec un motif (casse, produit manquant, usage perso…). Rien ne s'efface : chaque mouvement reste dans l'historique.
- **Inventaire** : comptez, saisissez, l'écart est enregistré en correction.

## Ventes et clients

- **Annuler une vente** : écran Ventes du jour → la vente → Annuler, avec un motif. Le stock revient.
- **Clients à crédit** : fiche client → enregistrer un paiement quand il rembourse (compté dans l'encaissé du jour).
- **Dépenses** : notez-les chaque jour (loyer, transport…) pour un bénéfice réaliste.

## Anomalies

L'écran Anomalies liste ce qui est à vérifier (stock négatif après une synchronisation, vente à revoir). Traitez-les chaque semaine. Une vente faite hors ligne sur un produit épuisé est acceptée : le stock devient négatif et une anomalie vous prévient.

## Comptes

Écran Utilisateurs : créez un compte vendeur (mot de passe provisoire à remettre en main propre), désactivez-le quand la personne part. Le journal d'activité (écran Historique) dit qui a fait quoi.

## Rapports

Écran Rapports : ventes, meilleures ventes, stock, dépenses, dettes. Export **PDF** ou **Excel** par le bouton de téléchargement. Le bénéfice affiché est estimé au prix d'achat.

## Sauvegardes et sécurité

- Les sauvegardes tournent chaque nuit (voir `mise-en-service.md`). **Chaque mois**, faites le test de restauration.
- Gardez la phrase secrète des sauvegardes hors du serveur.
- Ne donnez jamais l'accès administrateur à un vendeur.

## Mise à jour de l'application

Un message « Une nouvelle version est prête » apparaît : touchez **Mettre à jour** quand vous le voulez. S'il y a des ventes en attente d'envoi, attendez qu'elles partent.

## En cas de panne

- **Pas d'Internet à la boutique** : on vend quand même, tout part plus tard.
- **Application inaccessible** : continuer sur le cahier papier, puis ressaisir ensuite. Contactez la personne qui gère le serveur.
