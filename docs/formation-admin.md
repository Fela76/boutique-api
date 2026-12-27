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

## Ajout rapide et produits à compléter

- **Ajouter un produit vite** : Produits > **Ajouter un produit vite**. Photo, nom, « Combien j'en ai », « Vendu par ». Le prix de vente se donne tout de suite ou plus tard. Dans **Plus d'options** : catégorie, code-barres, « M'avertir quand il reste », prix d'achat. Cochez **Plusieurs produits à la suite** pour ranger tout un rayon.
- **Profil de la boutique** : au tout premier démarrage, la boutique est préparée avec les listes de départ de votre métier. Pour une boutique d’électronique et d’électroménager : unités (pièce, paire, lot, boîte, paquet, carton, mètre, rouleau, kit, set, douzaine), 15 catégories de produits (Téléphones, Accessoires téléphone, Audio, Informatique…), 10 catégories de dépenses (dont groupe électrogène et carburant, douane et dédouanement) et une alerte proposée à 2. **Vous pouvez tout renommer, désactiver ou compléter** ; le profil lui-même ne se change pas.
- **Noms proposés à la frappe** (boutique d’électronique seulement) : dans **Ajouter un produit**, dans **Créer ce produit** pendant une vente et dans la série **Plusieurs produits à la suite**, les deux premières lettres du nom font apparaître jusqu’à 6 idées (**char** → _Chargeur Samsung 25 W_). Toucher une idée remplit le nom et la catégorie, si cette catégorie existe encore et n’est pas désactivée ; sinon la catégorie reste vide. Vos propres produits passent en premier.
  ![Les noms proposés](images/suggestions-noms.png)
  ![Une suggestion choisie : nom et catégorie remplis](images/suggestions-choisie.png)
- **Ajouter du stock** : sur la fiche du produit, **Ajouter du stock**. Si vous donnez le **prix payé** (et le fournisseur), l'application crée un achat « arrivé et payé » : le coût de revient reste juste. Sans prix, le stock entre en « Arrivage » et le produit va dans « À compléter ».
- **Ce que les vendeurs peuvent faire** : ajouter un produit, en créer un pendant une vente, ajouter du stock. Ils ne voient et n'écrivent jamais de prix d'achat ni de prix de vente ; ce qu'ils ajoutent arrive dans **À compléter**.
- **À compléter** (Accueil > À surveiller, ou Produits > « Produits à compléter ») : pour chaque produit, **Compléter** (prix d'achat, seuil) ou **C'est bon**. Un produit sort de la liste dès qu'il a son prix d'achat et son seuil.
  ![L'écran À compléter](images/ajout-rapide-a-completer.png)

![Ajouter du stock](images/ajout-rapide-ajouter-du-stock.png)

- **Seuil proposé par défaut** : en haut de l'écran « À compléter ». Il est appliqué aux produits ajoutés sans seuil (0 = aucun).
- **Bénéfice** : un produit sans prix d'achat n'est pas compté à zéro. Ses ventes sont mises de côté et l'Accueil dit « Calculé sur X % des ventes » tant que des coûts manquent.
- **Historique du stock** : les entrées s'appellent « Stock de départ » et « Arrivage ». Elles peuvent être annulées comme les autres mouvements, et ne sont jamais comptées comme des pertes.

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

Écran Utilisateurs : créez un compte vendeur (identifiant : 3 à 32 lettres minuscules, chiffres, point ou tiret, ou un numéro de téléphone ; mot de passe provisoire d'au moins 8 caractères avec une lettre et un chiffre, à remettre en main propre), désactivez-le quand la personne part. Le journal d'activité (écran Historique) dit qui a fait quoi.

## Rapports

- **Détail et gros** : le rapport des ventes sépare ce qui s'est vendu au détail, en gros, et « Non classé » (les ventes faites avant l'arrivée des tarifs). Les prix pratiqués montrent, par produit, le tarif, le prix le plus bas, le plus haut et le prix moyen. Le PDF et l'Excel les reprennent.
  Écran Rapports : ventes, meilleures ventes, stock, dépenses, dettes. Export **PDF** ou **Excel** par le bouton de téléchargement. Le bénéfice affiché est estimé au prix d'achat.

## Mot de passe oublié (patron)

- **Ajoutez votre e-mail dès maintenant** : Réglages > Mon profil > « E-mail de récupération ». Saisissez l'adresse et votre mot de passe actuel, puis le code à 6 chiffres reçu par e-mail (valable 10 minutes, 5 essais). Tant que l'adresse n'est pas vérifiée, l'accueil vous le rappelle. **Sans e-mail vérifié, personne ne peut vous aider** si vous oubliez votre mot de passe.
- **Si vous l'oubliez** : écran de connexion > « Mot de passe oublié ? » > votre identifiant ou votre e-mail. Un lien arrive par e-mail (regardez aussi les **spams**), valable 30 minutes et une seule fois. Touchez-le, choisissez le nouveau mot de passe, puis connectez-vous.
- L'application répond toujours la même chose, que l'adresse existe ou non : c'est voulu, pour ne rien révéler à un inconnu.
- Après le changement, **tous vos appareils sont déconnectés** et vous recevez un e-mail de confirmation. Si ce n'est pas vous, appelez le numéro de la boutique indiqué dans l'e-mail. Un téléphone resté hors ligne peut encore accepter l'ancien mot de passe jusqu'à sa prochaine connexion à Internet (7 jours au plus).
- **Vos vendeurs** n'ont pas d'e-mail : s'ils oublient leur mot de passe, réinitialisez-le vous-même (Réglages > Équipe).

## Sauvegardes et sécurité

- Les sauvegardes tournent chaque nuit (voir `mise-en-service.md`). **Chaque mois**, faites le test de restauration.
- Gardez la phrase secrète des sauvegardes hors du serveur.
- Ne donnez jamais l'accès administrateur à un vendeur.

## Mise à jour de l'application

Un message « Une nouvelle version est prête » apparaît : touchez **Mettre à jour** quand vous le voulez. S'il y a des ventes en attente d'envoi, attendez qu'elles partent.

## En cas de panne

- **Pas d'Internet à la boutique** : on vend quand même, tout part plus tard.
- **Application inaccessible** : continuer sur le cahier papier, puis ressaisir ensuite. Contactez la personne qui gère le serveur.
