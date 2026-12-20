# Guide de l'administrateur

## Chaque jour

1. **Le matin** : ouvrez l'écran d'accueil. Regardez « À surveiller » (stock bas, anomalies, dettes).
2. **Pendant la journée** : vérifiez que le voyant de connexion est vert sur la caisse.
3. **Le soir** : comparez l'argent encaissé du tableau de bord avec la caisse comptée (espèces, Orange Money, MTN MoMo).

## Produits et stock

- **Créer un produit** : nom, unité, prix de vente, prix d'achat, code-barres (ou code interne généré), seuil d'alerte. Ajoutez un conditionnement (ex. Carton = 24 pièces) si besoin.
- **Prix détail et gros** : chaque vente se négocie, donc la fiche ne demande que les planchers : **minimum détail** et, si vous vendez en gros, **minimum gros** (en général plus bas). Minimum gros vide = le minimum détail s'applique. Chaque carton a ses propres minimums. L'import Excel accepte la colonne « Prix minimum gros ».
- **Recevoir de la marchandise** : écran Achats → créer, puis **Recevoir**. Le stock monte de la quantité reçue ; les frais s'ajoutent au coût de revient.
- **Sorties et corrections** : toujours avec un motif (casse, produit manquant, usage perso…). Rien ne s'efface : chaque mouvement reste dans l'historique.
- **Inventaire** : comptez, saisissez, l'écart est enregistré en correction.

## Ventes et clients

- **Annuler une vente** : écran Ventes du jour → la vente → Annuler, avec un motif. Le stock revient.
- **Clients à crédit** : fiche client → enregistrer un paiement quand il rembourse (compté dans l'encaissé du jour).
- **Dépenses** : notez-les chaque jour (loyer, transport…) pour un bénéfice réaliste.

## Anomalies

L'écran Anomalies liste ce qui est à vérifier (stock négatif après une synchronisation, vente à revoir). Traitez-les chaque semaine. Une vente faite hors ligne sur un produit épuisé est acceptée : le stock devient négatif et une anomalie vous prévient.

## Réglages

Réglages est une liste de sections (sur ordinateur, la liste est à gauche et la section à droite). Un bouton **Enregistrer** apparaît en bas dès que vous changez quelque chose ; il disparaît une fois enregistré. Si vous quittez avec des changements non enregistrés, l'application vous prévient. Rien n'est obligatoire sauf le nom de la boutique.

- **Ma boutique** : logo (choisissez une image, elle est recadrée en carré et réduite toute seule ; « Retirer » l'enlève), nom, slogan, adresse, téléphones, WhatsApp, e-mail, RCCM et NIF.
- **Reçu** : cochez ce que le reçu affiche (logo, adresse, téléphones, RCCM et NIF, QR code), écrivez le message du bas (« Merci de votre visite »), choisissez 58 ou 80 mm pour le ticket (le PDF reste en A4). L'aperçu bouge en direct.
- **Ventes et paiements** : activez ou coupez Espèces, Orange Money, MTN Mobile Money (un au moins reste actif) et notez votre numéro marchand : il s'imprime sur le reçu d'un paiement mobile. Un moyen coupé n'est plus proposé à la caisse ; une vente faite hors ligne avec un moyen coupé depuis est gardée et signalée « à vérifier ».
- **Équipe et appareils** : utilisateurs, appareils autorisés, catégories de produits et de dépenses.
- **Mon profil**, **Apparence** et **À propos** existent aussi pour vos vendeurs.
- Chaque changement des réglages de la boutique est inscrit au journal : qui, quand, ancienne et nouvelle valeur.

## Comptes

Écran Utilisateurs : créez un compte vendeur (mot de passe provisoire à remettre en main propre), désactivez-le quand la personne part. Le journal d'activité (écran Historique) dit qui a fait quoi.

## Rapports

- **Détail et gros** : le rapport des ventes sépare ce qui s'est vendu au détail, en gros, et « Non classé » (les ventes faites avant l'arrivée des tarifs). Les prix pratiqués montrent, par produit, le tarif, le prix le plus bas, le plus haut et le prix moyen. Le PDF et l'Excel les reprennent.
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
