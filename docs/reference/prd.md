# PRD — Application de gestion de boutique (V1)

Nov 23, 2026 · @FelaDev

## 1. Résumé

La V1 est une application web progressive (PWA) qui permet à une boutique générale de vendre, suivre son stock et ses dettes clients, même sans Internet, avec lecture des codes-barres. Elle vise un commerçant qui utilise un logiciel de gestion pour la première fois.

| Élément          | Choix V1                                                                           |
| ---------------- | ---------------------------------------------------------------------------------- |
| Commerce         | Une boutique générale, un seul stock central                                       |
| Utilisateurs     | Propriétaire (administrateur) et vendeurs                                          |
| Appareils        | Ordinateur, tablette, téléphone (navigateur ou PWA installée)                      |
| Langue et devise | Français, franc guinéen (GNF, sans centimes)                                       |
| Connexion        | En ligne, et hors ligne sur un appareil principal avec synchronisation automatique |
| Source           | Cahier des charges « Version simple avec hors ligne et codes-barres »              |

Ce PRD traduit le cahier des charges en exigences testables. Il ajoute les règles de gestion qui n'y étaient pas tranchées (section 6). Elles sont marquées comme décisions et peuvent être modifiées avant le développement.

## 2. Problème, objectifs et indicateurs

Aujourd'hui, la boutique suit ses ventes, son stock et ses dettes sur cahier ou de mémoire. Le propriétaire ne sait pas précisément ce qu'il a vendu, ce qui manque, ni qui lui doit de l'argent. Les coupures d'Internet rendent les outils en ligne peu fiables.

**Objectifs de la V1**

1. Enregistrer une vente en quelques secondes, par scan ou recherche.
2. Connaître à tout moment la quantité disponible de chaque produit.
3. Suivre l'argent encaissé et les dettes clients.
4. Continuer à vendre pendant une coupure, sans perte ni doublon.
5. Être prise en main par un débutant avec une formation courte.

**Indicateurs de succès (mesurés après 1 mois d'utilisation)**

| Indicateur                                                           | Cible               |
| -------------------------------------------------------------------- | ------------------- |
| Temps pour une vente de 3 articles scannés, paiement en espèces      | 30 secondes maximum |
| Ventes de la journée saisies dans l'application                      | 100 %               |
| Ventes hors ligne perdues ou dupliquées                              | 0                   |
| Écart entre stock affiché et stock compté, sur 20 produits contrôlés | 5 % maximum         |
| Temps de formation d'un vendeur jusqu'à sa première vente seul       | 30 minutes maximum  |

## 3. Utilisateurs

Deux profils seulement. Chaque personne a son propre compte, et chaque opération garde le nom de son auteur.

| Profil         | Qui                                                       | Besoin principal                                           | Ce qu'il peut faire                                                                         | Ce qu'il ne voit pas                                           |
| -------------- | --------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Administrateur | Le propriétaire de la boutique, peu habitué aux logiciels | Savoir ce qui se vend, ce qui manque, qui doit de l'argent | Tout : produits, ventes, stock, achats, dépenses, clients, utilisateurs, rapports, réglages | —                                                              |
| Vendeur        | Employé au comptoir, souvent sur téléphone ou tablette    | Vendre vite sans se tromper de prix                        | Vendre, chercher et scanner un produit, créer un client, voir ses propres ventes du jour    | Prix d'achat, bénéfices, ventes des autres, rapports, réglages |

Le propriétaire vend aussi. Les profils gérant, caissier et magasinier sont reportés après la V1, mais le système de permissions doit permettre de les ajouter sans refonte.

## 4. Périmètre V1

La V1 couvre la vente au quotidien et ce qu'il faut pour qu'elle soit juste : produits, stock, clients à crédit, achats et dépenses simples.

| Module         | Inclus en V1                                                                                                                                                                                                                                                                                                                                                           | Reporté                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Comptes        | Connexion, 2 profils (Administrateur, Vendeur), comptes par employé, mot de passe provisoire à changer, désactivation, révocation d'un appareil                                                                                                                                                                                                                        | Rôles gérant, caissier, magasinier ; permissions personnalisées                           |
| Produits       | Fiche, catégories à un niveau (créées depuis le formulaire), 15 unités + unités personnalisées, prix d'achat et prix minimum facultatif (pas de prix de vente : il se négocie), conditionnements (carton, pack…) avec leur prix minimum, fournisseur principal facultatif, seuil d'alerte, date de péremption facultative, code-barres fabricant ou interne, étiquette | Prix demi-gros, images, plusieurs codes-barres par produit                                |
| Codes-barres   | Lecteur USB/Bluetooth (HID), caméra du téléphone, codes internes EAN-13, QR code de vente sur le reçu                                                                                                                                                                                                                                                                  | Impression d'étiquettes en série sur imprimante dédiée                                    |
| Ventes         | Panier à la pièce ou au conditionnement, prix négocié sur chaque ligne (contrôlé par le prix minimum et le coût de revient), paiement espèces / Orange Money / MTN / partagé, monnaie rendue, remise plafonnée, reçu, annulation par l'admin, ventes du jour, historique complet des ventes avec filtres                                                               | Retours partiels d'articles, avoirs                                                       |
| Crédit clients | Fiche client (modifiable, désactivable), vente partiellement payée, remboursements, liste des dettes                                                                                                                                                                                                                                                                   | Date d'échéance et relances                                                               |
| Stock          | Mouvements tracés et consultables un par un, correction et sortie hors vente avec motif, annulation d'un mouvement par mouvement inverse, inventaire par session, valeur du stock au coût de revient, alertes stock faible / épuisé / bientôt périmé                                                                                                                   | Plusieurs dépôts, transferts, suivi par lot (premier entré, premier sorti)                |
| Achats         | Fournisseurs (fiche, création, modification), fournisseur facultatif partout, achat saisi par conditionnement, réception ligne par ligne (partielle possible), frais d'achat répartis dans le coût de revient, payé / reste dû, paiement des dettes fournisseurs, liste « À commander »                                                                                | Bons de commande envoyés au fournisseur, retours fournisseur avec avoir                   |
| Dépenses       | Saisie, modification et annulation, catégories de dépenses gérables                                                                                                                                                                                                                                                                                                    | Justificatifs joints                                                                      |
| Rapports       | Ventes et encaissements par période, par moyen de paiement et par vendeur, meilleures ventes, valeur du stock, pertes par motif, produits qui dorment, marge au coût de revient, dépenses, dettes, export PDF et Excel                                                                                                                                                 | Graphiques avancés, comptabilité                                                          |
| Hors ligne     | Ventes et, pour l'admin, le travail de tous les jours : clients, fournisseurs, achats, dépenses, stock, inventaire, produits ; synchronisation                                                                                                                                                                                                                         | Comptes, modification des réglages, import, rapports complets et exports (voir section 7) |
| Caisse         | —                                                                                                                                                                                                                                                                                                                                                                      | Sessions de caisse avec ouverture et clôture                                              |
| Paiements      | Saisie manuelle de la référence Mobile Money                                                                                                                                                                                                                                                                                                                           | Intégration API Orange Money / MTN                                                        |

## 5. User stories et critères d'acceptation

71 stories réparties en 9 modules. Priorité P1 = indispensable au lancement, P2 = attendu en V1 mais peut arriver en fin de V1. Admin = administrateur.

### 5.1 Comptes et accès

| ID     | Story                                                                                               | Critères d'acceptation                                                                                                         | Prio |
| ------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---- |
| CPT-01 | En tant qu'admin, je configure la boutique (nom, adresse, téléphone, logo) au premier lancement.    | Ces informations apparaissent sur chaque reçu. L'assistant ne s'affiche qu'une fois.                                           | P1   |
| CPT-02 | En tant qu'utilisateur, je me connecte avec mon identifiant (téléphone ou nom) et mon mot de passe. | Mauvais mot de passe : message clair. 5 échecs : blocage de 10 minutes.                                                        | P1   |
| CPT-03 | En tant qu'admin, je crée, modifie et désactive un compte vendeur.                                  | Un compte désactivé ne peut plus se connecter, même hors ligne après la prochaine synchronisation. Ses ventes passées restent. | P1   |
| CPT-04 | En tant qu'admin, je réinitialise le mot de passe d'un vendeur.                                     | Le vendeur doit changer le mot de passe à la connexion suivante.                                                               | P1   |
| CPT-05 | En tant que vendeur, je ne vois que les écrans de mon profil.                                       | Les accès sont vérifiés par le serveur, pas seulement masqués dans l'interface.                                                | P1   |

### 5.1 bis Récupération du mot de passe du patron

Seul le **patron** (compte administrateur) peut avoir un e-mail de récupération. Les vendeurs n'en ont pas : le patron les débloque (CPT-04). Pas de codes de secours. Décision : ADR 0014.

| ID     | Story                                                                       | Critères d'acceptation                                                                                                                                                                                                                                                                                         | Prio |
| ------ | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| REC-01 | En tant que patron, j'ajoute un e-mail de récupération.                     | Réglages > Mon profil. Le mot de passe actuel est exigé. Un code à 6 chiffres part vers la nouvelle adresse (valable 10 minutes, 5 essais, puis nouveau code). L'adresse ne sert qu'une fois vérifiée. Une adresse appartient à un seul compte. L'API refuse un e-mail sur un compte vendeur.                  | P1   |
| REC-02 | En tant que patron, je change mon e-mail de récupération en sécurité.       | Mot de passe actuel et nouveau code exigés. Un message d'avertissement part vers l'ANCIENNE adresse vérifiée (sans écrire la nouvelle en clair).                                                                                                                                                               | P1   |
| REC-03 | En tant que patron sans e-mail vérifié, je suis invité à en ajouter un.     | Rappel discret sur l'accueil : « Ajoutez un e-mail pour pouvoir récupérer votre mot de passe. » Il disparaît dès que l'adresse est vérifiée. Rien pour un vendeur.                                                                                                                                             | P2   |
| REC-04 | En tant que patron, je demande un lien si j'ai oublié mon mot de passe.     | Écran de connexion > « Mot de passe oublié ? », page publique. Identifiant ou e-mail. Réponse TOUJOURS identique (compte inconnu, vendeur, sans e-mail, non vérifié, désactivé). L'e-mail ne part que pour un patron actif avec un e-mail vérifié. Limites : 3 par heure par compte, 10 par heure par adresse. | P1   |
| REC-05 | En tant que patron, je choisis un nouveau mot de passe avec le lien.        | Le lien vaut 30 minutes et sert une seule fois ; un lien plus récent remplace les anciens. Règle du nouveau mot de passe du catalogue. Lien expiré, utilisé ou faux : message clair et bouton « Recevoir un nouveau lien ».                                                                                    | P1   |
| REC-06 | En tant que patron, mon compte est protégé après le changement.             | Toutes les sessions sont fermées et les liens en attente annulés ; l'obligation de changer le mot de passe est levée ; un e-mail de confirmation (date, heure, téléphone de la boutique) part ; l'action est inscrite au journal d'audit, sans donnée sensible. Retour à la connexion avec un message.         | P1   |
| REC-07 | En tant que patron, un autre appareil ne garde pas mon ancien mot de passe. | Un appareil resté hors ligne accepte l'ancien mot de passe jusqu'à sa prochaine connexion au réseau (7 jours au plus). Dès qu'il parle au serveur, la session est refusée et la copie locale du mot de passe est effacée.                                                                                      | P1   |
| REC-08 | En tant qu'exploitant, je choisis comment les e-mails partent.              | `MAIL_PROVIDER=console` (développement : l'e-mail est écrit dans les journaux) ou `brevo` (API HTTP). `brevo` sans clé : l'API refuse de démarrer, avec un message clair. Les liens utilisent `WEB_URL`, jamais l'en-tête Host.                                                                                | P1   |

### 5.2 Produits, catégories et codes-barres

| ID     | Story                                                                                                                                                                       | Critères d'acceptation                                                                                                                                                                                                                                                                                                                                                      | Prio |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| PRD-01 | En tant qu'admin, j'ajoute un produit : nom, unité de vente, catégorie, fournisseur principal, prix d'achat, prix minimum, seuil d'alerte, date de péremption, code-barres. | Nom et unité sont obligatoires ; catégorie, fournisseur, péremption et prix minimum facultatifs. Aucun prix de vente n'est demandé. Unité, catégorie et fournisseur se choisissent dans une liste déroulante avec recherche, qui permet d'en créer un nouveau sans quitter le formulaire. Un prix minimum inférieur au prix d'achat affiche un avertissement, sans bloquer. | P1   |
| PRD-02 | En tant qu'admin, je scanne le code fabricant pour le remplir.                                                                                                              | Le champ code-barres reçoit le scan. Un code déjà utilisé par un produit actif est refusé avec le nom de ce produit.                                                                                                                                                                                                                                                        | P1   |
| PRD-03 | En tant qu'admin, je génère un code interne pour un produit sans code-barres.                                                                                               | Code EAN-13 commençant par 20 à 29, unique, clé de contrôle valide.                                                                                                                                                                                                                                                                                                         | P1   |
| PRD-04 | En tant qu'admin, j'imprime ou télécharge une étiquette (nom, code-barres).                                                                                                 | PDF imprimable, plusieurs étiquettes par page A4, code lisible par un lecteur standard.                                                                                                                                                                                                                                                                                     | P2   |
| PRD-05 | En tant qu'utilisateur, je recherche un produit par nom, début de nom ou code.                                                                                              | Résultats dès 2 caractères, en moins de 300 ms sur 5 000 produits, en ligne et hors ligne. Filtres catégorie, état du stock, fournisseur (dont « Sans fournisseur »), actif/inactif ; tri ; pagination.                                                                                                                                                                     | P1   |
| PRD-06 | En tant qu'admin, je modifie ou désactive un produit.                                                                                                                       | Un produit désactivé n'apparaît plus à la vente mais reste dans l'historique. Chaque changement de prix est historisé.                                                                                                                                                                                                                                                      | P1   |
| PRD-07 | En tant qu'admin, j'importe une liste de produits depuis un fichier Excel/CSV.                                                                                              | Modèle téléchargeable. Les lignes en erreur sont listées sans bloquer les autres.                                                                                                                                                                                                                                                                                           | P2   |
| PRD-08 | En tant qu'admin, je définis les conditionnements d'un produit (ex. Carton = 24 pièces, Pack = 6).                                                                          | Chaque conditionnement a un nom et un nombre d'unités de base (entier > 1). Le stock reste tenu dans l'unité de base et s'affiche aussi en conditionnements (« 34 pcs = 2 cartons + 10 pcs »).                                                                                                                                                                              | P1   |
| PRD-09 | En tant qu'admin, je fixe un prix minimum par conditionnement (prix de gros).                                                                                               | Le prix minimum du carton est facultatif ; l'écran montre le minimum par pièce qui en résulte (« soit 24 167 / pièce au minimum »).                                                                                                                                                                                                                                         | P1   |

**Catégories**

| ID     | Story                                                                                                        | Critères d'acceptation                                                                                                                                                            | Prio |
| ------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| CAT-01 | En tant qu'admin, je crée, renomme et désactive une catégorie.                                               | Liste sur un seul niveau, sans sous-catégories. Nom unique. Une catégorie qui contient des produits ne peut être que désactivée : elle n'est plus proposée, ses produits restent. | P1   |
| CAT-02 | En tant qu'admin, une liste de catégories courantes m'est proposée au premier lancement.                     | Alimentation, Boissons, Hygiène et beauté, Entretien, Quincaillerie, Divers. Je peux tout modifier ou refuser.                                                                    | P2   |
| CAT-03 | En tant qu'utilisateur, je filtre les produits par catégorie dans la liste des produits et l'écran de vente. | Filtre en un clic, groupe « Sans catégorie » visible, fonctionne hors ligne.                                                                                                      | P1   |

### 5.3 Ventes

| ID     | Story                                                                                                | Critères d'acceptation                                                                                                                                                                                                                                                                                                                                                                           | Prio |
| ------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| VTE-01 | En tant que vendeur, je scanne un produit et il s'ajoute au panier.                                  | Ajout en moins de 300 ms. Un second scan du même produit augmente la quantité de 1.                                                                                                                                                                                                                                                                                                              | P1   |
| VTE-02 | En tant que vendeur, un code inconnu m'affiche un message clair.                                     | Message « Produit introuvable » avec choix : rechercher par nom, ou (admin seulement) créer le produit.                                                                                                                                                                                                                                                                                          | P1   |
| VTE-03 | En tant que vendeur, je modifie la quantité ou retire un article avant validation.                   | Quantité décimale acceptée si l'unité est kg ou litre, entière sinon. Total recalculé immédiatement.                                                                                                                                                                                                                                                                                             | P1   |
| VTE-04 | En tant que vendeur, j'applique une remise dans la limite autorisée.                                 | Remise en montant ou en % sur le total, après la négociation des lignes. Plafond fixé par l'admin (défaut 0 %). Au-delà : refusée. Pour le vendeur, la remise est aussi limitée pour qu'aucun article ne passe sous son prix minimum. L'admin est prévenu (prix minimum, ou « Vente à perte ») et peut valider quand même.                                                                       | P2   |
| VTE-12 | En tant que vendeur ou admin, je négocie le prix de chaque article avec le client avant d'encaisser. | La ligne arrive sans prix (« Mettre le prix ») ; le prix se tape et se corrige d'un toucher, à la pièce comme au carton. Une ligne sans prix bloque l'encaissement. Sous le prix minimum : refusé au vendeur, alerte à confirmer pour l'admin. Sous le coût de revient : alerte « Vente à perte », montrée à l'admin seulement (elle révélerait le prix d'achat). Le reçu porte le prix négocié. | P1   |
| VTE-05 | En tant que vendeur, j'encaisse en espèces et vois la monnaie à rendre.                              | Je saisis le montant donné ; l'écran affiche la monnaie. Montants proposés en raccourci (5 000, 10 000, 20 000 GNF).                                                                                                                                                                                                                                                                             | P1   |
| VTE-06 | En tant que vendeur, j'encaisse par Orange Money ou MTN.                                             | Champ référence de transaction facultatif.                                                                                                                                                                                                                                                                                                                                                       | P1   |
| VTE-07 | En tant que vendeur, je partage le paiement entre plusieurs moyens.                                  | La somme des montants ne peut pas dépasser le total. Si elle est inférieure, la vente passe en crédit (VTE-08).                                                                                                                                                                                                                                                                                  | P1   |
| VTE-08 | En tant que vendeur, je valide une vente partiellement payée.                                        | Un client est obligatoire. Le reste dû s'ajoute à sa dette.                                                                                                                                                                                                                                                                                                                                      | P1   |
| VTE-09 | En tant que vendeur, j'obtiens un reçu après validation.                                             | Reçu affiché, imprimable (A4 ou ticket 58/80 mm), partageable en PDF ou WhatsApp.                                                                                                                                                                                                                                                                                                                | P1   |
| VTE-10 | En tant que vendeur, je consulte mes ventes du jour.                                                 | Liste avec heure, total, statut de synchronisation.                                                                                                                                                                                                                                                                                                                                              | P1   |
| VTE-11 | En tant qu'admin, j'annule une vente avec un motif.                                                  | La vente reste visible, marquée annulée. Le stock est remis et la dette éventuelle annulée. Hors ligne, seulement pour une vente déjà présente sur l'appareil (SYN-11).                                                                                                                                                                                                                          | P1   |

**Historique des ventes**

| ID     | Story                                                                          | Critères d'acceptation                                                                                                                                                                                                                                                                                                                                                                             | Prio |
| ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| HIS-01 | En tant qu'utilisateur, je retrouve une vente du jour en scannant.             | Bouton de scan dans la recherche de « Ventes du jour » : un produit affiche les ventes qui le contiennent, le QR code du reçu ouvre la vente. Le lecteur USB/Bluetooth fonctionne dans ce champ.                                                                                                                                                                                                   | P1   |
| HIS-02 | En tant qu'admin, je consulte l'historique de toutes les ventes.               | Période (Aujourd'hui, 7 jours, Ce mois, Cette année, Personnalisée), recherche par numéro, produit, client ou scan, filtres (vendeur, appareil, moyen de paiement, statut, type de vente, client, catégorie ou produit, montant min/max), tri, liste groupée par jour, pagination « 20 sur 412 », bandeau de résumé (nombre, total, encaissé, crédit, remises). Le vendeur ne voit que ses ventes. | P1   |
| HIS-03 | En tant qu'admin, j'ouvre une vente depuis l'historique et j'exporte la liste. | Détail : lignes, paiements, reçu à réimprimer ou partager, mouvements de stock liés, « Annuler la vente ». Export PDF et Excel de la liste filtrée. Hors ligne, seules les ventes de l'appareil sont affichées, avec un message.                                                                                                                                                                   | P2   |

### 5.4 Clients et crédit

| ID     | Story                                                                                 | Critères d'acceptation                                                                          | Prio |
| ------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---- |
| CLI-01 | En tant que vendeur, je crée un client (nom, téléphone facultatif) pendant une vente. | Création sans quitter l'écran de vente, possible hors ligne. Doublon de téléphone signalé.      | P1   |
| CLI-02 | En tant qu'admin, je vois la liste des clients qui doivent de l'argent.               | Tri par montant dû, total général en haut.                                                      | P1   |
| CLI-03 | En tant qu'admin, j'enregistre un remboursement de dette.                             | Montant ≤ dette. Moyen de paiement choisi. Reçu de remboursement. Possible hors ligne (SYN-12). | P1   |
| CLI-04 | En tant qu'admin, je consulte la fiche d'un client.                                   | Ventes, paiements, solde, observations.                                                         | P2   |

### 5.5 Stock

| ID     | Story                                                                | Critères d'acceptation                                                                                                                                                                                                                                                                       | Prio |
| ------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| STK-01 | En tant qu'admin, je vois le stock de chaque produit et sa valeur.   | Quantité en unité de base et en conditionnements, seuil, état (normal, faible, épuisé, négatif, bientôt périmé). Valeur totale du stock au coût de revient, et par catégorie. Recherche, filtres, tri, pagination.                                                                           | P1   |
| STK-02 | En tant qu'admin, je corrige un stock avec un motif.                 | Je saisis la quantité comptée, l'application calcule l'écart. Motifs (RG-24) : produit endommagé, date dépassée, produit manquant, erreur de saisie, comptage, autre. « Autre » rend la précision obligatoire. La correction est un mouvement, l'ancien chiffre reste visible.               | P1   |
| STK-03 | En tant qu'admin, je consulte les mouvements de stock.               | Liste de tous les mouvements ou d'un produit : date, type, quantité, auteur, motif, opération liée. Filtres produit, type, utilisateur, période ; pagination.                                                                                                                                | P1   |
| STK-04 | En tant qu'admin, je vois ce qu'il faut commander (« À commander »). | Produits au seuil ou en dessous, groupés par fournisseur principal (groupe « Sans fournisseur » pour les autres), quantité proposée en conditionnements, bouton « Créer l'achat » qui préremplit un achat.                                                                                   | P1   |
| STK-05 | En tant qu'admin, j'enregistre une sortie hors vente.                | Produit, quantité, motif parmi : produit endommagé, date dépassée, produit manquant, consommation de la boutique, retour au fournisseur (fournisseur facultatif), autre. Précision obligatoire pour « Autre ». Perte estimée en GNF affichée.                                                | P1   |
| STK-06 | En tant qu'admin, je fais un inventaire.                             | Je crée une session, ajoute les produits par recherche ou scan, saisis les quantités comptées. L'application montre chaque écart en unités et en GNF. À la validation, chaque écart devient un mouvement « Inventaire ». Une session validée ne se modifie plus. Historique des inventaires. | P1   |
| STK-07 | En tant qu'admin, j'ouvre le détail d'un mouvement.                  | Produit, type, quantité (unités et conditionnements), stock avant et après, valeur en GNF, date, utilisateur, appareil, motif, précision, opération liée cliquable, état de synchronisation.                                                                                                 | P1   |
| STK-08 | En tant qu'admin, j'annule un mouvement erroné.                      | Le mouvement n'est jamais supprimé : un mouvement inverse est créé avec un motif obligatoire, et les deux restent liés et visibles (RG-25). Les mouvements de vente s'annulent par l'annulation de la vente.                                                                                 | P2   |
| STK-09 | En tant qu'admin, je suis alerté des produits bientôt périmés.       | Un produit dont une réception porte une date de péremption dans les 30 jours apparaît en « Bientôt périmé » sur l'Accueil et dans Stock.                                                                                                                                                     | P2   |

### 5.5 bis Ajout rapide

| ID     | Story                                                                 | Critères d'acceptation                                                                                                                                                                                                                                                  | Prio |
| ------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| AJR-01 | En tant qu'admin ou vendeur, j'ajoute un produit en quelques gestes.  | Écran « Ajouter un produit » : photo, nom, « Combien j'en ai », « Vendu par » (pièce préchoisie). Le reste est dans « Plus d'options ». Le produit est créé avec son stock de départ en une seule opération ; un nom déjà pris propose d'ajouter du stock à ce produit. | P1   |
| AJR-02 | En tant que vendeur, je crée un produit manquant pendant une vente.   | Depuis Vendre, « Créer ce produit » (aucun résultat, ou code scanné inconnu avec le code prérempli). Nom, combien il en reste, vendu par ; le produit est mis au panier sans quitter la vente ni vider le panier. Marche sans Internet.                                 | P1   |
| AJR-03 | En tant qu'admin ou vendeur, j'ajoute du stock à un produit.          | « Ajouter du stock » sur la fiche : quantité (ou nombre de cartons, avec le calcul « = 60 litres entrent dans le stock »). Le patron peut donner le prix payé et le fournisseur : un achat arrivé et payé est alors créé. Sinon, mouvement « Arrivage ».                | P1   |
| AJR-04 | En tant qu'admin ou vendeur, je range plusieurs produits à la suite.  | Option « Plusieurs produits à la suite » : l'écran se vide après chaque ajout, un compteur et « Terminer » donnent le résumé.                                                                                                                                           | P2   |
| AJR-05 | En tant qu'admin, je complète les produits ajoutés vite.              | Écran « À compléter » (ligne dans « À surveiller » de l'Accueil) : prix d'achat, seuil, produits ajoutés par un vendeur. Filtres par raison, « Compléter » sur place, « C'est bon ». Un produit sort de la liste dès qu'il est complet.                                 | P1   |
| AJR-06 | En tant qu'admin, je règle le seuil proposé par défaut.               | Un nombre, 0 = aucun, appliqué aux produits ajoutés sans seuil.                                                                                                                                                                                                         | P2   |
| AJR-07 | En tant qu'admin, mon bénéfice reste juste quand un coût est inconnu. | Les ventes au coût inconnu sont exclues du bénéfice ; la phrase « Calculé sur X % des ventes » apparaît quand X < 100.                                                                                                                                                  | P1   |

### 5.5 ter Profils de boutique et suggestions de noms

| ID     | Story                                                                         | Critères d’acceptation                                                                                                                                                                                                                                                                                         | Prio |
| ------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| PRF-01 | En tant que gérant d’une boutique d’électronique, je démarre avec mes listes. | Le seed lit `SEED_PROFIL` : `ELECTRONIQUE` crée 11 unités (pièce, paire, lot, boîte, paquet, carton, mètre, rouleau, kit, set, douzaine), 15 catégories de produits (Téléphones … Divers), 10 catégories de dépenses et un seuil d’alerte par défaut de 2. Sans valeur : `GENERAL`, listes d’avant inchangées. | P1   |
| PRF-02 | En tant que patron, je peux tout changer après le départ.                     | Unités, catégories et dépenses créées par un profil se renomment, se désactivent et se complètent comme les autres ; le profil lui-même n’est pas modifiable depuis l’interface (V1).                                                                                                                          | P1   |
| PRF-03 | En tant qu’admin ou vendeur, je saisis un nom plus vite.                      | Boutique `ELECTRONIQUE` seulement : dès 2 lettres, jusqu’à 6 suggestions de noms (sans accent ni majuscule, sur n’importe quel mot) dans « Ajouter un produit », la création pendant une vente et la série « plusieurs produits à la suite ». Aucun prix ni stock ; marche sans Internet.                      | P1   |
| PRF-04 | En tant qu’utilisateur, une suggestion remplit aussi la catégorie.            | Toucher une suggestion remplit le nom (modifiable) et la catégorie si elle existe et est active ; sinon la catégorie reste vide, sans erreur. Les noms des produits déjà créés sont proposés en premier ; un nom déjà pris garde « Ajouter du stock à ce produit ».                                            | P1   |
| PRF-05 | En tant qu’utilisateur, les puces « Vendu par » suivent mon métier.           | L’ordre des unités est celui du profil (pièce préchoisie) ; une boutique sans ordre (`GENERAL`) garde le tri par nom.                                                                                                                                                                                          | P2   |

### 5.6 Approvisionnement et fournisseurs

| ID     | Story                                                                                                              | Critères d'acceptation                                                                                                                                                                                                                               | Prio |
| ------ | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| ACH-01 | En tant qu'admin, j'enregistre un achat : date, fournisseur facultatif, produits, conditionnement, quantité, coût. | Chaque ligne se saisit dans un conditionnement du produit (ex. 10 cartons de 24 à 252 000) ; l'application affiche « = 240 pcs · 10 500 / pièce » et calcule le total. Fournisseur : fiche existante, nom libre ou « Fournisseur non précisé ».      | P1   |
| ACH-02 | En tant qu'admin, j'indique le montant payé au fournisseur.                                                        | Reste dû affiché. Sans fournisseur et pas entièrement payé : avertissement « le reste dû ne pourra pas être suivi », sans bloquer (RG-23).                                                                                                           | P1   |
| ACH-03 | En tant qu'admin, je réceptionne la marchandise, ligne par ligne.                                                  | Pour chaque ligne : quantité reçue maintenant (« Ligne complète » en un geste), date de péremption facultative. Une réception partielle laisse le reste « en attente » et peut être complétée plus tard. Le stock n'augmente que de ce qui est reçu. | P1   |
| ACH-06 | En tant qu'admin, j'ajoute les frais d'achat (transport, manutention).                                             | Les frais sont répartis sur les unités reçues au prorata de leur valeur ; le coût de revient de chaque produit les inclut (RG-22).                                                                                                                   | P1   |
| ACH-07 | En tant qu'admin, j'ouvre le détail d'un achat.                                                                    | Lignes, quantités reçues et en attente, frais, paiements, reste dû, badges réception (Reçu, Reçu partiel, En attente) et paiement (Payé, Payé partiel, Non payé). Boutons Réceptionner et Payer.                                                     | P1   |
| ACH-08 | En tant qu'admin, je retrouve un achat.                                                                            | Recherche (fournisseur, produit, numéro), filtres période, fournisseur (dont « Sans fournisseur »), état de paiement, état de réception ; tri ; pagination.                                                                                          | P1   |

| ID     | Story                                                                                       | Critères d'acceptation                                                                                                                                                                  | Prio |
| ------ | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| ACH-04 | En tant qu'admin, j'enregistre un paiement à un fournisseur pour un achat pas encore soldé. | Montant ≤ reste dû. Date et moyen de paiement. Le reste dû de l'achat et du fournisseur diminue. Possible hors ligne (SYN-12).                                                          | P1   |
| ACH-05 | En tant qu'admin, j'enregistre un achat ponctuel sans fiche fournisseur (ex. au marché).    | Fournisseur laissé vide ou nom libre. Toujours accepté ; avertissement si l'achat n'est pas payé en totalité (RG-23).                                                                   | P1   |
| FRN-01 | En tant qu'admin, je crée et modifie la fiche d'un fournisseur.                             | Nom de l'entreprise obligatoire ; contact, téléphone, quartier, adresse et e-mail facultatifs. Doublon de téléphone signalé. Fiche désactivable, jamais supprimée si elle a des achats. | P1   |
| FRN-02 | En tant qu'admin, je vois ce que je dois à chaque fournisseur.                              | Liste triable par montant dû, avec recherche et filtre « avec dette ». La fiche montre le contact, ses achats, ses paiements et le solde, avec les boutons Payer et Nouvel achat.       | P1   |

### 5.7 Dépenses

| ID     | Story                                       | Critères d'acceptation                                                                                                         | Prio |
| ------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---- |
| DEP-01 | En tant qu'admin, j'enregistre une dépense. | Catégorie (loyer, électricité, transport, communication, entretien, salaires, autres), montant, date, description facultative. | P2   |

### 5.8 Tableau de bord et rapports

| ID     | Story                                                                       | Critères d'acceptation                                                                                                         | Prio |
| ------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---- |
| RAP-01 | En tant qu'admin, je vois à l'accueil l'essentiel du jour.                  | Total des ventes, montant encaissé, nombre de ventes, produits à réapprovisionner, état de connexion et opérations en attente. | P1   |
| RAP-02 | En tant qu'admin, je consulte les ventes et encaissements d'une période.    | Aujourd'hui, 7 jours, ce mois, dates choisies. Détail par moyen de paiement et par vendeur.                                    | P1   |
| RAP-03 | En tant qu'admin, je vois les produits les plus vendus.                     | Top 10 en quantité et en montant sur la période.                                                                               | P2   |
| RAP-04 | En tant qu'admin, je vois les dépenses et les dettes clients d'une période. | Totaux par catégorie ; total dû par client.                                                                                    | P2   |
| RAP-05 | En tant qu'admin, j'exporte un rapport en PDF.                              | En-tête de la boutique, période, date d'export.                                                                                | P2   |

### 5.9 Hors ligne

| ID     | Story                                                                 | Critères d'acceptation                                                                                                                                   | Prio |
| ------ | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| OFF-01 | En tant que vendeur, je vends sans Internet sur l'appareil principal. | Les stories VTE-01 à VTE-10, VTE-12 et CLI-01 fonctionnent hors ligne. L'admin peut aussi travailler hors ligne sur les opérations listées en section 7. | P1   |
| OFF-02 | En tant qu'utilisateur, je vois toujours l'état de la connexion.      | Indicateur permanent : en ligne, hors ligne, X opérations en attente, erreur.                                                                            | P1   |
| OFF-03 | En tant qu'admin, je vois et traite les conflits de synchronisation.  | Liste des ventes « à vérifier » avec la raison. Bouton pour marquer comme vérifié ou corriger le stock.                                                  | P1   |

## 6. Règles de gestion

Ces règles ne figuraient pas toutes dans le cahier des charges. Celles marquées « Décision » sont proposées et restent modifiables avant le développement.

| ID    | Règle                                                                                                                                                                                                                                                               | Statut             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| RG-01 | Les montants sont des nombres entiers en GNF, sans centimes.                                                                                                                                                                                                        | Cahier des charges |
| RG-02 | Le stock d'un produit est la somme de ses mouvements (réceptions d'achat, ventes, annulations, corrections, sorties hors vente, inventaires). Il n'est jamais modifié directement.                                                                                  | Décision           |
| RG-03 | Aucune opération validée n'est supprimée. Une erreur se corrige par une annulation ou une correction tracée.                                                                                                                                                        | Cahier des charges |
| RG-04 | Le prix de chaque ligne se négocie à la vente, par le vendeur comme par l'admin, pour la pièce comme pour le conditionnement (RG-26). En plus, une remise sur le total reste possible : plafonnée pour le vendeur par l'admin (0 % par défaut), libre pour l'admin. | Décision           |
| RG-05 | Une vente enregistre, pour chaque article, le prix négocié et le coût de revient du moment. Un changement de prix ultérieur ne modifie pas les ventes passées.                                                                                                      | Décision           |
| RG-06 | Le coût de revient d'un produit prend le coût unitaire de la dernière réception, frais d'achat compris. Il sert à la marge et à la valeur du stock.                                                                                                                 | Décision           |
| RG-07 | Une vente distingue trois montants : montant donné par le client, montant réglé sur la vente, monnaie rendue. Seul le montant réglé compte dans les encaissements.                                                                                                  | Décision           |
| RG-08 | Si le montant réglé est inférieur au total, la vente est à crédit : un client est obligatoire et le reste s'ajoute à sa dette.                                                                                                                                      | Cahier des charges |
| RG-09 | « Montant encaissé aujourd'hui » = paiements des ventes du jour + remboursements de dettes reçus aujourd'hui.                                                                                                                                                       | Décision           |
| RG-10 | « Total des ventes du jour » = total des ventes validées du jour, payées ou à crédit, hors ventes annulées.                                                                                                                                                         | Décision           |
| RG-11 | Seul l'admin annule une vente, avec un motif. Hors ligne, il ne peut annuler qu'une vente déjà présente sur son appareil. L'annulation remet le stock et annule la dette liée.                                                                                      | Décision           |
| RG-12 | Une vente peut rendre le stock négatif. Elle n'est jamais bloquée pour cette raison ; le produit est signalé « stock négatif ».                                                                                                                                     | Décision           |
| RG-13 | Un achat et une vente se saisissent dans un conditionnement du produit (ex. 10 cartons de 24). Le stock est toujours tenu dans l'unité de base du produit.                                                                                                          | Décision           |
| RG-14 | Le stock n'augmente qu'à la réception d'un achat, et seulement de la quantité reçue. Une réception peut être partielle.                                                                                                                                             | Cahier des charges |
| RG-15 | Un même code-barres ne peut pas être attribué à deux produits actifs.                                                                                                                                                                                               | Cahier des charges |
| RG-16 | Les codes internes sont au format EAN-13 avec un préfixe 20 à 29 (plage réservée à l'usage interne en magasin).                                                                                                                                                     | Décision           |
| RG-17 | Les quantités décimales ne sont acceptées que pour les unités au poids, au volume ou à la longueur (kg, g, litre, ml, mètre ; 3 décimales maximum).                                                                                                                 | Décision           |
| RG-18 | Le numéro de reçu a la forme `<code appareil>-<numéro>` (ex. A1-000042), unique même hors ligne.                                                                                                                                                                    | Décision           |
| RG-19 | Le remboursement d'une dette ne peut pas dépasser le montant dû.                                                                                                                                                                                                    | Décision           |

**RG-20 — Préparation au SaaS (Décision).** La V1 ne gère qu'une boutique, mais chaque table métier porte dès le départ un identifiant de boutique (`boutique_id`), et chaque requête serveur filtre sur la boutique de l'utilisateur connecté. Le passage à plusieurs boutiques abonnées se fera alors sans migration des données. L'inscription en ligne, les abonnements et le paiement restent hors de la V1.

**RG-21 — Unité de base et conditionnements (Décision).** Un produit a une unité de base (pièce, kg, litre…) qui porte son stock, et des conditionnements facultatifs (Carton = 24 pièces, Pack = 6). Chaque conditionnement peut avoir son prix minimum ; son prix de vente se négocie comme celui de la pièce (RG-26). Vendre 1 carton retire 24 pièces du stock.

**RG-22 — Frais d'achat (Décision).** Le transport et la manutention d'un achat sont saisis sur l'achat et répartis sur les unités reçues au prorata de leur valeur. Ils entrent dans le coût de revient, pas dans les dépenses.

**RG-23 — Fournisseur facultatif (Décision).** Le fournisseur n'est jamais obligatoire : produit, achat, sortie « Retour au fournisseur ». Un achat pas entièrement payé et sans fournisseur est accepté avec un avertissement, car son reste dû ne pourra pas être suivi.

**RG-24 — Motifs neutres (Décision).** Les motifs de sortie et de correction décrivent un constat, sans accuser personne : produit endommagé, date dépassée, produit manquant, consommation de la boutique, retour au fournisseur, erreur de saisie, comptage, autre. « Autre » exige une précision.

**RG-25 — Annulation d'un mouvement (Décision).** Un mouvement de stock ne se supprime jamais. L'admin l'annule par un mouvement inverse, avec un motif ; les deux restent liés et visibles.

**RG-26 — Prix négocié à la vente (Décision).** Le prix de vente enregistré sur un produit ou un conditionnement (facultatif) est **proposé** quand l'article entre au panier, y compris un produit qu'on vient de créer en ajout rapide : le vendeur peut le changer, le prix se fixe à chaque vente, après discussion avec le client. Sans prix de vente, c'est le **prix minimum** du tarif de la ligne (détail ou gros ; pour un carton ou un sac, son minimum, sinon celui de la pièce × le contenu) qui est proposé : le vendeur peut le monter, jamais descendre dessous. Changer de tarif change le prix proposé, pas un prix tapé par le vendeur. Sans prix ni minimum, le prix est à saisir (« Mettre le prix »). Deux contrôles par ligne : sous le **coût de revient**, une alerte « Vente à perte » demande confirmation à l'admin, et n'est jamais montrée au vendeur (SYN-04) ; sous le **prix minimum** du produit ou du conditionnement (facultatif), la ligne est refusée au vendeur, et l'admin peut passer après confirmation. Les rapports montrent, par produit et par vendeur, le prix moyen pratiqué. Chaque ligne se vend au **tarif détail ou gros** : le produit et le conditionnement ont un minimum pour chacun (minimum gros vide = minimum détail ; voir ADR 0010). Remplace l'ancienne règle « prix bloqué pour le vendeur ».

**RG-27 — Entrée de stock (Décision).** Du stock peut entrer sans achat par un mouvement « Entrée » (motif « Stock de départ » ou « Arrivage »). Il s'annule comme tout mouvement (RG-25) et n'est jamais compté comme une perte. Avec un prix payé par le patron, l'entrée est un achat arrivé et payé : le coût de revient et la dette fournisseur restent justes (RG-22).

**RG-28 — Coût inconnu (Décision).** Un produit ajouté sans prix d'achat a un coût inconnu, pas un coût de zéro. Ses ventes sont exclues du bénéfice, qui dit sur quelle part des ventes il est calculé. Le coût devient connu à la première réception ou quand le prix d'achat est saisi.

**RG-29 — Le vendeur ne voit ni ne saisit aucun prix d'achat (Décision).** Un vendeur qui ajoute un produit ou du stock n'envoie ni prix d'achat, ni prix de vente, ni minimums, ni fournisseur : l'API les refuse (403) même envoyés à la main. Le produit est signalé « À compléter » au patron.

## 7. Mode hors ligne et synchronisation

Une vente faite sans Internet est enregistrée sur l'appareil, puis envoyée au serveur dès le retour du réseau. Grâce à son identifiant unique, le serveur l'enregistre une seule fois, même si l'envoi est répété.

_(Schéma « cycle d'une vente hors ligne · 4 étapes, 3 issues » : voir la version en ligne du document.)_

Le serveur accepte toujours une vente déjà faite au client : en cas de conflit, il la garde et la signale à l'admin au lieu de la refuser.

**Ce qui fonctionne sans Internet**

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

**Exigences**

| ID     | Exigence                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SYN-01 | Chaque navigateur ou téléphone reçoit un code (A1, A2…) **tout seul** à sa première connexion (identifiant d'installation envoyé à la connexion). Les numéros de reçu commencent par ce code (A1-000042), même hors ligne. L'admin renomme un appareil ou le retire (Réglages > Appareils) : il est déconnecté tout de suite et refusé à la connexion (`DEVICE_REVOKED`) jusqu'à sa réactivation. Réinstaller l'application crée un nouvel appareil. 20 appareils actifs au plus. |
| SYN-02 | L'appareil génère un identifiant unique (UUID) pour chaque vente, ligne, paiement et client. Un envoi déjà reçu est ignoré par le serveur, qui répond comme s'il venait de l'enregistrer.                                                                                                                                                                                                                                                                                         |
| SYN-03 | L'appareil garde une copie du catalogue, des clients et des réglages de la boutique. Elle est rafraîchie à chaque connexion et toutes les 5 minutes en ligne.                                                                                                                                                                                                                                                                                                                     |
| SYN-04 | Le prix d'achat et les données financières ne sont jamais copiés sur l'appareil d'un vendeur.                                                                                                                                                                                                                                                                                                                                                                                     |
| SYN-05 | Un utilisateur peut se connecter hors ligne s'il s'est connecté en ligne sur cet appareil dans les 7 derniers jours.                                                                                                                                                                                                                                                                                                                                                              |
| SYN-06 | Au retour du réseau, les opérations partent automatiquement, dans leur ordre de création. En cas d'échec, nouvelles tentatives espacées et bouton « Réessayer ».                                                                                                                                                                                                                                                                                                                  |
| SYN-07 | Une vente est marquée « à vérifier » si elle rend le stock négatif, si un prix négocié par un vendeur est sous le prix minimum en vigueur sur le serveur, ou si un produit a été désactivé entre-temps. Elle garde le prix payé par le client.                                                                                                                                                                                                                                    |
| SYN-08 | La déconnexion est bloquée tant que des opérations sont en attente. Une alerte apparaît si des opérations attendent depuis plus de 24 heures.                                                                                                                                                                                                                                                                                                                                     |
| SYN-09 | Les données locales sont stockées dans IndexedDB, avec une demande de stockage persistant au navigateur pour éviter leur effacement automatique.                                                                                                                                                                                                                                                                                                                                  |

**Règles des opérations admin hors ligne**

| ID     | Règle                                                                                                                                                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SYN-10 | Hors ligne, le vendeur ne peut que vendre et créer un client. L'admin fait hors ligne les opérations du tableau ci-dessus ; chacune suit les mêmes permissions qu'en ligne.                                                                    |
| SYN-11 | Hors ligne, l'admin ne peut annuler qu'une vente déjà présente sur son appareil. Une vente d'un autre appareil pas encore reçue ne peut pas être annulée.                                                                                      |
| SYN-12 | Un remboursement de dette client ou un paiement fournisseur fait hors ligne est toujours accepté. S'il rend la dette négative (paiement en double sur deux appareils), il est marqué « à vérifier ».                                           |
| SYN-13 | Un produit créé hors ligne est accepté. Si son code-barres est déjà pris par un autre produit actif, le produit est créé sans code et marqué « à vérifier ».                                                                                   |
| SYN-14 | Si un produit est modifié sur deux appareils, la dernière modification l'emporte. L'autre reste dans l'historique et l'admin est prévenu si un prix a été écrasé.                                                                              |
| SYN-15 | Achats, dépenses, sorties et annulations de mouvement faits hors ligne s'ajoutent sans conflit.                                                                                                                                                |
| SYN-16 | Les opérations sont traitées dans leur ordre de création. Si l'une ne peut pas encore être traitée, les suivantes attendent avec elle (un paiement d'achat ne passe jamais avant son achat).                                                   |
| SYN-17 | Un inventaire retient l'heure de comptage de chaque produit. L'écart se calcule sur le stock de ce moment-là : les mouvements faits après sont conservés, et un mouvement fait avant mais reçu après la validation n'est pas compté deux fois. |
| SYN-18 | Si le réseau coupe pendant un envoi, avant la réponse du serveur, l'appareil renvoie les mêmes opérations (sans doublon, SYN-02) puis recharge entièrement ses données.                                                                        |
| SYN-19 | Une opération refusée par le serveur reste dans Synchronisation avec la raison, jusqu'à ce que l'utilisateur la traite.                                                                                                                        |

## 8. Parcours et écrans

L'écran de vente est l'écran central : un vendeur y arrive directement après sa connexion, l'admin en un clic depuis l'accueil.

**Navigation**

| Profil         | Menu principal (barre en bas sur téléphone, à gauche sur ordinateur)                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Administrateur | Accueil · Vendre · Produits · Clients · Plus (Achats et fournisseurs, Catégories, Dépenses, Stock, Rapports, Utilisateurs, Réglages) |
| Vendeur        | Vendre · Mes ventes · Produits                                                                                                       |

**Parcours de vente type (espèces)**

1. Le vendeur scanne le premier produit ; il s'ajoute au panier avec la quantité 1.
2. Il scanne les autres produits ou les cherche par nom ; il ajuste une quantité si besoin.
3. Il appuie sur « Encaisser » ; le total s'affiche en grand.
4. Il choisit « Espèces » et touche le montant donné (ex. 50 000 GNF) ; la monnaie à rendre s'affiche.
5. Il valide ; le reçu s'affiche avec les boutons Imprimer, PDF, WhatsApp et Nouvelle vente.

Variantes : paiement partagé (plusieurs lignes de paiement), crédit (choix ou création du client, puis montant versé), Mobile Money (référence facultative).

**Écrans de la V1**

| Écran                    | Contenu                                                                                                                               | Profil                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Connexion                | Identifiant, mot de passe, indicateur en ligne / hors ligne                                                                           | Tous                                               |
| Nouveau mot de passe     | Changement obligatoire du mot de passe provisoire à la première connexion                                                             | Tous                                               |
| Accueil                  | Ventes du jour, encaissé, bénéfice estimé, à surveiller (stock faible, épuisés, bientôt périmés, ventes à vérifier), dernières ventes | Admin (vendeur : ses ventes)                       |
| Vendre                   | Recherche et scan, ajout rapide par catégorie, panier à la pièce ou au conditionnement, total, Encaisser                              | Tous                                               |
| Encaisser                | Moyens de paiement, paiement partagé, montant donné, monnaie, remise plafonnée, client si crédit                                      | Tous                                               |
| Reçu                     | Aperçu avec QR code de vente, impression, PDF, WhatsApp                                                                               | Tous                                               |
| Ventes du jour           | Liste, recherche et scan, filtres, statut de synchronisation                                                                          | Tous                                               |
| Historique des ventes    | Périodes, recherche et scan, filtres, résumé, pagination, détail d'une vente, export                                                  | Admin (vendeur : ses ventes)                       |
| Produits                 | Liste, recherche, filtres, tri ; fiche produit, nouveau et modifier le produit, conditionnements, étiquette                           | Tous (lecture seule pour le vendeur)               |
| Catégories               | Liste, créer, renommer, désactiver                                                                                                    | Admin                                              |
| Stock                    | Valeur du stock, par catégorie, états, recherche et filtres, raccourcis À commander, Inventaire, Mouvements, Sortie                   | Admin                                              |
| Mouvements               | Liste filtrable ; détail d'un mouvement, annulation par mouvement inverse                                                             | Admin                                              |
| Sortie hors vente        | Produit, quantité, motif, précision, perte estimée                                                                                    | Admin                                              |
| À commander              | Produits sous le seuil groupés par fournisseur, Créer l'achat                                                                         | Admin                                              |
| Inventaires              | Liste des sessions ; session : ajout par recherche ou scan, quantités comptées, écarts, validation                                    | Admin                                              |
| Achats                   | Liste filtrable, nouvel achat, détail d'un achat, réceptionner, payer                                                                 | Admin                                              |
| Fournisseurs             | Liste, fiche, nouveau et modifier le fournisseur, paiement                                                                            | Admin                                              |
| Clients                  | Liste, dettes, fiche, nouveau, modifier, désactiver, remboursement                                                                    | Admin (création aussi par vendeur depuis la vente) |
| Dépenses                 | Liste par catégorie, nouvelle, modifier, annuler, catégories de dépenses                                                              | Admin                                              |
| Rapports                 | Périodes, ventes, encaissé, dépenses, dettes, moyens de paiement, vendeurs, stock et pertes, export PDF et Excel                      | Admin                                              |
| Synchronisation          | État, opérations en attente ou en erreur, ventes à vérifier                                                                           | Admin (vendeur : ses opérations)                   |
| Utilisateurs et réglages | Utilisateurs (ajouter, rôle, désactiver), boutique, plafond de remise, catégories, appareils et révocation                            | Admin                                              |

**Trois largeurs, deux thèmes (design Boutik v18 et v19).** Sur téléphone, une barre en bas (admin : Accueil, Vendre, scan, Ventes du jour, Plus ; vendeur : Vendre, Mes ventes, Produits). Sur tablette, un rail à gauche ; sur ordinateur, un menu latéral bleu nuit avec les modules. Chaque écran existe en mode clair et en mode sombre, au choix de l'utilisateur (par défaut, celui de l'appareil).

**Principes d'interface** : boutons d'au moins 44 px de haut, mots courants (« Encaisser » plutôt que « Valider la transaction »), montants en gros chiffres avec séparateur de milliers (125 000 GNF), messages courts de confirmation et d'erreur, 3 clics maximum pour une vente simple après le dernier scan.

## 9. Exigences non fonctionnelles

L'application doit rester rapide sur un téléphone Android d'entrée de gamme et une connexion 3G instable.

| Domaine       | Exigence                                          | Cible                                                                                                              |
| ------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Performance   | Ajout d'un article scanné au panier               | < 300 ms                                                                                                           |
| Performance   | Validation d'une vente (en ligne ou hors ligne)   | < 1 s                                                                                                              |
| Performance   | Premier chargement de l'application en 3G         | < 5 s ; suivants < 2 s (cache)                                                                                     |
| Volume        | Catalogue géré sans ralentissement                | 5 000 produits, 50 000 ventes par an                                                                               |
| Appareils     | Navigateurs supportés                             | Chrome Android et ordinateur, Edge, Safari iOS 16 et plus                                                          |
| Appareils     | Écrans                                            | De 360 px (téléphone) à 1920 px (ordinateur)                                                                       |
| Hors ligne    | Ventes conservées sans réseau                     | Au moins 7 jours ou 2 000 ventes                                                                                   |
| Fiabilité     | Ventes perdues ou dupliquées à la synchronisation | 0                                                                                                                  |
| Sécurité      | Mots de passe                                     | Hachés (bcrypt ou argon2), 6 caractères minimum                                                                    |
| Sécurité      | Sessions                                          | Jeton d'accès court + jeton de renouvellement ; déconnexion à distance d'un compte désactivé                       |
| Sécurité      | Transport                                         | HTTPS obligatoire                                                                                                  |
| Sécurité      | Permissions                                       | Vérifiées côté serveur sur chaque requête                                                                          |
| Traçabilité   | Journal                                           | Auteur, date, appareil pour chaque vente, annulation, correction de stock, changement de prix, création de compte  |
| Sauvegarde    | Base de données                                   | Sauvegarde automatique quotidienne, gardée 30 jours, copie hors du serveur ; restauration testée une fois par mois |
| Disponibilité | Serveur                                           | 99 % hors maintenance ; le hors ligne couvre les coupures                                                          |
| Accessibilité | Lisibilité                                        | Texte 16 px minimum, contrastes suffisants, utilisable en plein soleil                                             |
| Langue        | Interface                                         | Français ; dates jj/mm/aaaa ; montants « 125 000 GNF »                                                             |

## 10. Contraintes techniques et dépendances

Next.js pour l'interface, NestJS pour le serveur, PostgreSQL pour les données ; le hors ligne repose sur IndexedDB et un Service Worker.

| Couche            | Choix                                                                                                       | Remarque                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Interface         | Next.js (App Router), Tailwind CSS ; écrans de l'application rendus côté client pour fonctionner hors ligne | TypeScript recommandé                                                    |
| PWA               | Service Worker (Serwist, compatible Next.js), manifeste installable                                         | Mise à jour de l'application signalée à l'utilisateur                    |
| Données locales   | IndexedDB via Dexie.js                                                                                      | File d'attente de synchronisation incluse                                |
| Scan caméra       | ZXing ou html5-qrcode                                                                                       | L'API native BarcodeDetector n'existe pas sur Safari iOS                 |
| Scan lecteur      | Lecteur USB/Bluetooth en mode clavier (HID)                                                                 | Détection par vitesse de frappe et touche Entrée finale                  |
| Serveur           | NestJS (Node.js, TypeScript), API REST                                                                      | Endpoint de synchronisation idempotent                                   |
| Base de données   | PostgreSQL                                                                                                  | Transactions sur chaque vente ; montants en BIGINT, quantités en NUMERIC |
| Accès aux données | Prisma ou Drizzle                                                                                           | Migrations versionnées                                                   |
| Reçus et rapports | Génération PDF côté navigateur (fonctionne hors ligne)                                                      | Mise en page A4 et ticket 58/80 mm                                       |
| Impression        | Impression via le navigateur                                                                                | Impression ESC/POS directe reportée                                      |
| Partage           | Web Share API (PDF) ; repli : lien WhatsApp avec le reçu en texte                                           | Le partage de fichiers n'est pas disponible partout                      |
| Hébergement       | Serveur VPS avec HTTPS pour l'application ; base PostgreSQL gérée par Neon                                  | Choisir un hébergeur avec bonne latence depuis la Guinée                 |

**Dépendances externes** : aucune API de paiement en V1. Les seules dépendances sont l'hébergeur, le nom de domaine et le certificat HTTPS.

**Matériel recommandé pour la boutique** : un téléphone ou une tablette Android récent comme appareil principal, un lecteur de codes-barres Bluetooth ou USB, et en option une imprimante ticket 58 ou 80 mm.

## 11. Jalons et critères de validation

La V1 se construit en 5 étapes, chacune fermée par un jalon testable. Aucune date n'est fixée à ce stade.

_(Schéma « feuille de route V1 · 5 étapes, 5 jalons » : voir la version en ligne du document.)_

L'étape 3 crée déjà les ventes avec des identifiants générés par l'appareil, pour que l'étape 4 n'ait pas à les réécrire.

**Critères de validation de la V1**, avec un accompagnement court du commerçant :

1. Se connecter et retrouver les principales fonctions.
2. Ajouter un produit et associer ou générer son code-barres.
3. Scanner un produit avec un lecteur compatible et le retrouver.
4. Enregistrer une vente en espèces, en Mobile Money, en paiement partagé et à crédit, et obtenir un reçu.
5. Constater la diminution du stock après une vente, et sa remise après annulation.
6. Couper Internet, enregistrer une vente hors ligne, puis la retrouver après synchronisation.
7. Vérifier qu'une même vente n'est pas dupliquée lors d'une nouvelle tentative de synchronisation.
8. Consulter les ventes du jour et les produits à réapprovisionner.
9. Deux appareils vendent hors ligne le même produit au-delà du stock : après synchronisation, les deux ventes sont présentes et le conflit est signalé à l'admin.

## 12. Risques, questions ouvertes et évolutions

Le risque principal est la synchronisation hors ligne ; elle est donc conçue dès l'étape 3 et testée à chaque jalon.

**Risques**

| Risque                                                    | Impact                | Parade                                                                                           |
| --------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Deux appareils vendent hors ligne le même produit         | Stock négatif, écarts | Un appareil principal recommandé ; ventes « à vérifier » (SYN-07)                                |
| Appareil perdu ou cassé avec des ventes non synchronisées | Ventes perdues        | Alerte après 24 h d'attente, déconnexion bloquée (SYN-08)                                        |
| Le navigateur efface les données locales                  | Ventes perdues        | Stockage persistant (SYN-09), PWA installée conseillée                                           |
| Scan caméra lent en faible lumière                        | Ventes ralenties      | Lecteur HID recommandé comme moyen principal                                                     |
| Commerçant peu à l'aise avec le numérique                 | Abandon de l'outil    | Formation en 3 opérations, interface à mots courants, test avec un vrai commerçant dès l'étape 3 |
| Projet trop long pour une seule personne                  | Retard                | Périmètre figé, stories P2 déplaçables après la V1                                               |

**Questions ouvertes**

| Question                    | Réponse (23/11/2026)                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| Une boutique ou plusieurs ? | Une seule boutique en V1. Passage prévu ensuite en SaaS, avec un abonnement par boutique. Voir RG-20. |
| Factures avec TVA ?         | Non, un reçu suffit en V1. Factures reportées.                                                        |
| Retours d'articles ?        | Non, l'annulation complète d'une vente suffit en V1.                                                  |

- [ ] Trouver une boutique pilote pour les tests (aucune identifiée pour l'instant ; nécessaire avant le jalon 5).
- [ ] Choisir l'hébergeur du serveur applicatif et le nom de domaine (base de données : Neon, décidé le 23/11/2026).
- [ ] Choisir le nom définitif de l'application.

**Évolutions après la V1** (ordre indicatif) : prix demi-gros, bons de commande envoyés au fournisseur, rôles gérant / caissier / magasinier, sessions de caisse, retours d'articles, suivi par lot (premier entré, premier sorti), plusieurs dépôts, factures, passage en SaaS avec abonnement par boutique, intégration Orange Money et MTN, notifications WhatsApp.
