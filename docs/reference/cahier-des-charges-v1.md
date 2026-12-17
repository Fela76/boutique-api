# Cahier des charges V1 — Boutik

Nov 24, 2026 · @FelaDev

La V1 est une application web installable (PWA) qui gère une seule boutique générale en Guinée : marchandises, stock, achats, ventes, crédits, dépenses et rapports, en GNF, avec ou sans internet pour le travail de tous les jours. Ce document remplace le cahier des charges V1 simplifié ; le détail des stories et des règles est dans le PRD.

## 1. Présentation

La V1 donne au commerçant la maîtrise de sa marchandise autant que de ses ventes : savoir ce qu'il a, ce qui va manquer, ce que vaut son stock et où passe ce qui disparaît.

- **Pays et monnaie** : Guinée, franc guinéen (GNF), montants entiers sans centimes, séparateur de milliers par espace.
- **Langue** : français. Dates au format JJ/MM/AAAA.
- **Une seule boutique** en V1. L'application est préparée pour devenir un service par abonnement (SaaS) pour plusieurs boutiques ensuite.
- **Appareils** : téléphones Android et iPhone, tablettes, ordinateurs, via le navigateur, avec installation sur l'écran d'accueil (PWA). L'interface est pensée d'abord pour le téléphone (barre du bas), et s'adapte à la tablette et à l'ordinateur avec un menu latéral. Elle existe en mode clair et en mode sombre.
- **Contexte** : connexion internet instable, petits téléphones, utilisateurs peu habitués aux logiciels. Gros boutons, textes clairs, peu d'étapes.
- **Moyens de paiement** : espèces, Orange Money, MTN Mobile Money, crédit, et paiement partagé entre plusieurs moyens. Les paiements Mobile Money sont saisis à la main en V1.
- **Nom provisoire** : Boutik. Le nom et l'hébergement définitifs restent à choisir.
- **Références** : les designs Boutik v18 (téléphone, clair et sombre) et v19 (tablette et ordinateur), faits avec Claude Design, le PRD et le document d'architecture.

## 2. Utilisateurs et accès

Deux profils en V1. Les autres rôles du cahier des charges complet (gérant, caissier, magasinier) viendront après.

| Profil                        | Où il travaille                   | Ce qu'il peut faire                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Administrateur (propriétaire) | Téléphone ou ordinateur           | Tout : vendre, gérer les produits, le stock, les achats, les fournisseurs, les clients, les dépenses, les rapports, les utilisateurs et les réglages ; annuler une vente ou un mouvement ; dépasser le plafond de remise |
| Vendeur                       | Téléphone ou tablette au comptoir | Vendre, encaisser, imprimer ou partager le reçu, créer un client pendant une vente, consulter les produits et ses propres ventes, changer son mot de passe                                                               |

- Chaque employé a son propre compte. L'administrateur crée le compte avec un **mot de passe provisoire**, que l'employé doit changer à sa première connexion.
- L'administrateur peut changer le rôle, réinitialiser le mot de passe et désactiver un compte.
- Chaque appareil a un **code** (A1, A2…) utilisé dans les numéros de reçu. L'administrateur peut **révoquer** un appareil perdu.
- Toutes les opérations importantes sont enregistrées avec leur auteur, leur appareil et leur date.

## 3. Le cycle de la marchandise

Le stock n'est jamais saisi à la main : il monte à la réception, descend à la vente, et bouge avec les ajustements, toujours avec un motif.

![Cycle de la marchandise](images/cycle-marchandise.png)

Quand un produit atteint son seuil, il passe dans « À commander » et le cycle recommence. Exemple : 10 cartons de 24 savons reçus = +240 pièces ; 1 carton vendu au prix de gros négocié et 5 savons au détail = −29 ; 2 savons abîmés sortis avec le motif « Produit endommagé » = −2 ; il reste 209 pièces.

## 4. Fonctionnalités par module

Toutes les listes de l'application (produits, stock, mouvements, achats, fournisseurs, clients, ventes, dépenses, utilisateurs, inventaires) ont une **recherche**, un bouton **Filtres** avec le nombre de filtres actifs, un **tri**, une **pagination** (« Voir plus », « 20 sur 128 ») et des états vide et chargement. Les listes de choix longues (unité, catégorie, fournisseur, client) sont des listes déroulantes avec recherche, qui permettent de créer un nouvel élément sans quitter le formulaire.

### 4.1 Produits et catégories

- Fiche produit : nom, unité de base, catégorie, fournisseur principal (facultatif), prix d'achat, prix de vente indicatif et prix minimum (facultatifs), seuil d'alerte, date de péremption (facultative), code-barres, statut actif ou inactif.
- Unités proposées : pièce, kg, g, litre, ml, mètre, sac, carton, paquet, boîte, bouteille, sachet, bidon, douzaine, lot, plus des unités créées par la boutique.
- **Conditionnements** : un produit peut avoir des conditionnements (Carton = 24 pièces, Pack = 6), chacun avec son prix de gros indicatif et son prix minimum.
- Code-barres : scan du code fabricant (lecteur USB/Bluetooth ou caméra), ou code interne EAN-13 généré par l'application, avec étiquettes PDF à imprimer.
- Catégories à un niveau : créer, renommer, désactiver. Une catégorie qui contient des produits se désactive, elle ne se supprime pas.
- Fiche produit : prix, marge, coût de revient, stock dans les deux unités, fournisseur, historique des prix et des mouvements.
- Import de produits depuis un fichier Excel ou CSV.

### 4.2 Stock

- Le stock de chaque produit s'affiche dans l'unité de base et en conditionnements (« 34 pcs = 2 cartons + 10 pcs »), avec son état : normal, faible, épuisé, négatif, bientôt périmé.
- **Valeur du stock** au coût de revient, au total et par catégorie.
- **Mouvements** : liste de tous les mouvements (vente, réception, sortie, correction, inventaire, annulation) et **détail d'un mouvement** : stock avant et après, valeur, auteur, appareil, motif, opération liée.
- **Sortie hors vente** avec motif : produit endommagé, date dépassée, produit manquant, consommation de la boutique, retour au fournisseur, autre. La perte estimée en GNF s'affiche.
- **Correction** : on saisit la quantité comptée, l'application enregistre l'écart avec un motif.
- **Inventaire** par session : on scanne ou cherche les produits, on saisit les quantités comptées, l'application montre les écarts en unités et en GNF, l'administrateur valide.
- **À commander** : produits au seuil ou en dessous, groupés par fournisseur, avec une quantité proposée et un bouton « Créer l'achat ».

### 4.3 Achats et fournisseurs

- Nouvel achat : fournisseur (fiche, nom libre ou aucun), lignes saisies dans un conditionnement (10 cartons de 24 à 252 000 GNF = 240 pièces), frais d'achat, montant payé, reste dû.
- **Réception** ligne par ligne : quantité reçue, date de péremption. Une réception partielle laisse le reste en attente.
- Détail d'un achat : lignes, reçu et en attente, frais, paiements, reste dû, badges Reçu / Reçu partiel / En attente et Payé / Payé partiel / Non payé.
- Fournisseurs : liste, fiche (contact, téléphone, quartier, adresse, e-mail), création, modification, achats, paiements et reste dû, paiement d'un fournisseur.

### 4.4 Ventes

- Vendre : recherche, scan, ajout rapide par catégorie, panier à la pièce ou au conditionnement, quantités décimales pour les unités au poids ou au volume.
- Encaisser : moyen de paiement, paiement partagé, montant donné et monnaie à rendre, montants rapides, remise plafonnée (le propriétaire peut dépasser le plafond), client obligatoire pour le crédit.
- Reçu numéroté par appareil (A1-000042) avec un QR code de la vente : impression, PDF, partage WhatsApp.
- Ventes du jour : liste avec recherche, scan d'un produit ou du QR code d'un reçu, filtres, statut de synchronisation.
- **Historique des ventes** : périodes (aujourd'hui, 7 jours, ce mois, cette année, personnalisée), recherche et scan, filtres (vendeur, appareil, moyen de paiement, statut, type de vente, client, produit, montant), résumé (nombre, total, encaissé, crédit, remises), détail d'une vente, export PDF et Excel. Le vendeur ne voit que ses ventes.
- Annulation d'une vente par l'administrateur seulement, avec un motif. Le stock revient et la dette liée est annulée.

### 4.5 Clients et crédits

- Fiche client : nom, téléphone, quartier, adresse, observations ; modifier, désactiver.
- Vente à crédit ou partiellement payée : le reste s'ajoute à la dette du client.
- Remboursement d'une dette, en une ou plusieurs fois, par n'importe quel moyen de paiement. Rappel par WhatsApp.
- Liste des clients avec dette, total dû par les clients.

### 4.6 Dépenses

- Saisie : catégorie, montant, description, date, moyen de paiement, auteur. Modification et annulation avec motif.
- Catégories initiales : loyer, électricité, transport, salaires, entretien, communication, réparations, autres ; gérables par l'administrateur.
- Total du mois et répartition par catégorie.

### 4.7 Accueil et rapports

- Accueil administrateur : ventes du jour, encaissé, bénéfice estimé, éléments à surveiller (stock faible, épuisés, bientôt périmés, ventes à vérifier), dernières ventes.
- Rapports par période : ventes, encaissements, ventes par moyen de paiement et par vendeur, meilleures ventes, produits qui dorment, valeur du stock, pertes par motif, marge au coût de revient, dépenses, dettes clients et fournisseurs.
- Export PDF et Excel.

### 4.8 Réglages

- Boutique : nom, adresse, téléphone, logo et message affichés sur le reçu.
- Plafond de remise du vendeur.
- Utilisateurs, appareils, catégories de produits et de dépenses.

## 5. Mode hors ligne

La boutique ne s'arrête jamais à cause d'une coupure : l'administrateur fait sans internet ce qu'il fait avec internet, et le vendeur continue de vendre. Le téléphone garde les opérations et les envoie au retour du réseau, dans l'ordre et sans doublon.

| Sans internet                                                                  | Disponible ?                                          |
| ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Consulter, rechercher et scanner les produits                                  | Oui                                                   |
| Vendre, encaisser, imprimer ou partager un reçu provisoire                     | Oui                                                   |
| Créer un client pendant une vente                                              | Oui                                                   |
| Voir ses ventes du jour sur cet appareil                                       | Oui                                                   |
| Se connecter (si l'appareil s'est connecté en ligne dans les 7 derniers jours) | Oui                                                   |
| Annuler une vente présente sur l'appareil                                      | Oui (admin)                                           |
| Créer ou modifier un client, encaisser un remboursement                        | Oui (admin)                                           |
| Créer ou modifier un fournisseur, le payer                                     | Oui (admin)                                           |
| Achats et réceptions, même partielles                                          | Oui (admin)                                           |
| Dépenses : saisir, modifier, annuler                                           | Oui (admin)                                           |
| Stock : sortie, correction, annulation d'un mouvement                          | Oui (admin)                                           |
| Inventaire : compter, valider, abandonner                                      | Oui (admin)                                           |
| Produits, conditionnements, catégories, unités                                 | Oui (admin)                                           |
| Traiter les opérations « à vérifier » déjà reçues sur l'appareil               | Oui (admin)                                           |
| Toute première connexion sur un appareil                                       | Non                                                   |
| Comptes des employés, mots de passe, appareils                                 | Non                                                   |
| Modifier les réglages de la boutique                                           | Non (ils restent lisibles, plafond de remise compris) |
| Import Excel, rapports complets, exports                                       | Non                                                   |
| Voir ce que les autres appareils ont fait depuis la coupure                    | Non : ça arrive au retour du réseau                   |

- Un indicateur est toujours visible : En ligne, Hors ligne avec le nombre d'opérations en attente, Synchronisation en cours, Erreur.
- Le serveur accepte toujours une vente faite hors ligne. Si elle pose problème (stock négatif, prix sous le minimum du produit, produit désactivé, dette négative), elle est mise **à vérifier** et l'administrateur choisit : accepter, corriger le stock ou annuler.
- Tant qu'une opération n'est pas partie, l'application l'affiche déjà (stock, dettes, listes) avec la mention « en attente ». Une fois partie, c'est le serveur qui fait foi.
- Une opération que le serveur refuse n'est jamais perdue en silence : elle reste visible dans Synchronisation, avec la raison.
- Un inventaire compté sans internet tient compte de l'heure du comptage : les ventes faites après ne faussent pas l'écart, et une vente faite avant mais envoyée en retard n'est pas retirée deux fois.

## 6. Règles de gestion essentielles

Le PRD (section 6) détaille ces règles sous leurs numéros RG-01 à RG-25.

1. **Le stock se calcule, il ne se tape pas.** Il est la somme des mouvements : réceptions, ventes, annulations, sorties, corrections, inventaires.
2. **Rien ne s'efface.** Une vente s'annule, un mouvement s'annule par un mouvement inverse ; l'original reste visible avec son motif.
3. **Unité de base et conditionnements.** Le stock est tenu dans l'unité de base ; vendre ou acheter 1 carton de 24 compte 24 pièces.
4. **Le stock n'augmente qu'à la réception**, et seulement de la quantité reçue.
5. **Coût de revient** = coût unitaire de la dernière réception, frais d'achat répartis compris. Il sert à la marge et à la valeur du stock.
6. **Le fournisseur est toujours facultatif.** Sans fournisseur, un reste dû ne peut pas être suivi : l'application l'avertit sans bloquer.
7. **Motifs neutres** : produit endommagé, date dépassée, produit manquant, consommation de la boutique, retour au fournisseur, erreur de saisie, comptage, autre (précision obligatoire).
8. **Une vente n'est jamais bloquée par le stock.** Si le stock devient négatif, le produit est signalé.
9. **Prix négocié à chaque vente.** Le prix de la fiche n'est qu'indicatif : le vendeur comme l'administrateur fixent le prix de chaque article avec le client, à la pièce ou au carton. Sous le prix minimum du produit, l'application refuse au vendeur ; l'administrateur peut passer après confirmation. Sous le coût de revient, elle alerte l'administrateur seul (« Vente à perte »), pour ne pas révéler le prix d'achat. Une remise sur le total reste possible, plafonnée pour le vendeur, et ne fait jamais passer un article sous son prix minimum. Une vente garde le prix négocié, le prix indicatif et le coût du moment.
10. **Crédit** : si le client paie moins que le total, la vente est à crédit, un client est obligatoire et le reste s'ajoute à sa dette. Un remboursement ne dépasse jamais la dette.
11. **Montants** : entiers en GNF. Quantités décimales seulement pour les unités au poids, au volume ou à la longueur.
12. **Codes-barres** : un code n'appartient qu'à un produit actif ; les codes internes sont des EAN-13 commençant par 20 à 29.

## 7. Exigences techniques et qualité

L'architecture retenue est décrite dans le document d'architecture ; elle remplace la proposition React / Express du cahier des charges complet.

| Sujet           | Exigence                                                                                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application web | Next.js (React), PWA installable, Tailwind, fonctionnement hors ligne (stockage local IndexedDB et file d'attente de synchronisation)                                |
| Serveur         | API REST NestJS (Node.js), version /api/v1                                                                                                                           |
| Base de données | PostgreSQL hébergé sur Neon, chaque table liée à une boutique pour le futur SaaS                                                                                     |
| Sécurité        | Mots de passe chiffrés, sessions courtes renouvelées, cookies sécurisés, permissions vérifiées par le serveur, blocage après 5 essais, HTTPS, journal des opérations |
| Rapidité        | Recherche d'un produit en moins de 300 ms sur 5 000 produits, en ligne et hors ligne ; vente complète en moins de 30 secondes                                        |
| Matériel        | Lecteurs de codes-barres USB et Bluetooth (mode clavier), caméra du téléphone, imprimante classique ou thermique                                                     |
| Accessibilité   | Zones tactiles d'au moins 44 px, contraste lisible au soleil, textes en français simple                                                                              |
| Sauvegarde      | Sauvegardes automatiques de la base, restauration testée                                                                                                             |

## 8. Hors V1 et critères de validation

**Prévu après la V1** : rôles gérant, caissier et magasinier ; sessions de caisse ; prix demi-gros ; bons de commande envoyés au fournisseur ; retours d'articles et avoirs ; suivi par lot ; plusieurs dépôts ; centre de notifications ; justificatifs de dépenses ; intégration Orange Money et MTN ; abonnements SaaS.

**La V1 est validée quand :**

1. Chaque utilisateur se connecte avec son compte et ne voit que ce que son profil permet.
2. Un produit se crée avec ses conditionnements, et les conversions (carton vers pièces) sont exactes à la vente comme à l'achat.
3. Un achat réceptionné en partie n'augmente le stock que de ce qui est reçu, et ses frais entrent dans le coût de revient.
4. Chaque vente, réception, sortie, correction et inventaire crée un mouvement consultable, avec auteur et motif.
5. Un inventaire validé ajuste le stock et montre les écarts en GNF.
6. La valeur du stock, les pertes par motif et la marge sont justes sur un jeu d'essai.
7. Les paiements partagés, les crédits et les remboursements sont correctement calculés.
8. Une journée de ventes faite hors ligne se synchronise sans perte ni doublon, et les cas à vérifier remontent à l'administrateur.
9. Les listes se filtrent et se paginent ; l'historique des ventes retrouve une vente par scan du reçu.
10. Les rapports s'exportent en PDF et en Excel.
