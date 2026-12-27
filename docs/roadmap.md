# Feuille de route V1 — tâches pour Claude Code

Ce fichier est **le même dans les deux dépôts** (`boutique-api` et `boutique-web`). Chaque tâche a une partie API et/ou une partie Web : dans un dépôt, on ne fait que la partie de ce dépôt.

**Règles**

- Une tâche = une branche `feature/<id>-<mot>` (ex. `feature/S-08-reception`), une session Claude Code, une merge request.
- On suit l'ordre. Une tâche Web commence quand sa partie API est fusionnée et que `openapi.json` est copié dans le web (`pnpm api:types`).
- Claude Code se lance dans le dossier `boutik/` qui contient les deux dépôts : `/tache S-08` fait la partie API puis la partie web ; `/verifier` vérifie les deux. (Lancé dans un seul dépôt, `/tache` ne fait que la partie de ce dépôt.)
- Une tâche finie : tests verts, documentation à jour, case cochée ici **dans les deux dépôts**.
- Références : `docs/reference/` (cahier des charges, PRD, architecture), `docs/design/` (web : Boutik v18, v18 sombre, v19 desktop), règles RG-xx et stories du PRD.
- Chaque écran web se fait en clair et en sombre, et sur les trois largeurs (téléphone, tablette, ordinateur).

**Légende** : `[ ]` à faire, `[x]` fait. Les stories (PRD-01, STK-05…) et règles (RG-21…) renvoient au PRD.

---

## Étape 0 — Mise en route

- [x] **F-01 — Base Neon et première migration** · API
  - Créer le projet Neon, remplir `.env` (`DATABASE_URL` poolée, `DIRECT_URL` directe).
  - `npx prisma migrate dev --create-only --name init`, coller `prisma/sql/contraintes-manuelles.sql` à la fin de la migration, puis `npx prisma migrate dev`.
  - `npm run seed` : boutique, 15 unités, 8 catégories de dépenses, administrateur.
  - Terminé quand : `npm run test:e2e` passe sur la base locale Docker et la migration s'applique sur Neon.
  - Reste à faire : appliquer la migration sur Neon avant la mise en service (voir D-05). Reporté, la base Neon n'existe pas encore.

- [x] **F-02 — Tout lancer en local** · API + Web
  - Depuis le dossier `boutik/` : `npm run preparer`, `npm run base:demarrer`, `npm run dev` (API sur 3000, web sur 3001, `BACKEND_URL` dans `boutique-web/.env.local`).
  - Terminé quand : l'admin du seed se connecte, change son mot de passe, crée un vendeur, et le vendeur se connecte.

- [x] **F-03 — Habillage Boutik v18 / v19** · Web
  - Polices Manrope et Geist Mono par `next/font`.
  - AppShell sur trois largeurs (`docs/design/README.md`) : barre du bas + scan au centre sur téléphone, rail de 92 px sur tablette, menu latéral de 236 px sur ordinateur ; menus différents pour l'admin et le vendeur. Écran `/plus` sur téléphone.
  - Mode sombre : classe `dark` sur `<html>`, choix gardé sur l'appareil, sinon celui du système ; bouton clair / sombre dans le menu latéral et dans Réglages ; pas de flash au chargement.
  - Connexion sur grand écran : carte centrée sur fond dégradé bleu nuit.
  - Composants partagés dans `components/shared/` : en-tête d'écran, carte de résumé, badge d'état, feuille plein écran.
  - Terminé quand : les écrans existants ressemblent au design en clair et en sombre, à 360 px, 820 px et 1280 px de large.

## Étape 2 — Catalogue

- [x] **C-01 — Unités** · API
  - Module `units` : `GET/POST /units`, `PATCH /units/:id` (renommer, désactiver). Nom unique par boutique (`NAME_ALREADY_USED`).
  - Terminé quand : tests du service et du repository, route documentée dans Swagger.

- [x] **C-02 — Catégories** · API + Web
  - API : `GET/POST /categories`, `PATCH /categories/:id` (CAT-01 à CAT-03).
  - Web : écran Catégories (liste, créer, renommer, désactiver).

- [x] **C-03 — Produits** · API
  - CRUD (PRD-01, PRD-05, PRD-06), historique des prix, coûts masqués sans `products.read-cost`, `GET /products/by-barcode/:code` qui trouve aussi le code d'un conditionnement.
  - Liste paginée : recherche (nom, code), filtres (catégorie, état du stock, fournisseur dont « sans fournisseur », actif), tri.
  - Unité décimale ou non : `DECIMAL_NOT_ALLOWED` (RG-17).

- [x] **C-04 — Conditionnements** · API
  - `PUT /products/:id/packagings` (remplace la liste) ; quantité entière > 1 (`PACKAGING_INVALID_QUANTITY`), nom unique par produit, code-barres unique (RG-15, RG-21). Utiliser `products/packaging.ts`.

- [x] **C-05 — Écrans produits** · Web
  - Composant de liste partagé : recherche, bouton Filtres avec badge, tri, « 8 sur 20 », « Voir plus », états vide et chargement. Il servira à toutes les listes.
  - Composant liste déroulante avec recherche et « + Créer » (unités, catégories ; fournisseurs en S-06).
  - Écrans Produits, Fiche produit (stock « 34 pcs = 2 cartons + 10 pcs » avec `lib/domain/packaging.ts`), Nouveau / Modifier le produit avec conditionnements.

- [x] **C-06 — Codes internes, étiquettes, import** · API + Web
  - Code EAN-13 interne (`products/ean13.ts`), `GET /products/:id/labels` (PDF A4), `POST /products/import` (CSV/Excel, lignes en erreur listées) — PRD-03, PRD-04, PRD-07.

- [x] **C-07 — Catalogue hors ligne et scan** · Web
  - Pull du catalogue dans Dexie (produits, conditionnements, unités, catégories), recherche locale < 300 ms sur 5 000 produits, lecteur USB/Bluetooth (mode clavier) et caméra.
  - Terminé quand : un produit ou son carton scanné est trouvé hors ligne.

## Étape 3 — Stock et approvisionnement

- [x] **S-01 — Grand livre du stock** · API
  - Service interne `StockLedger` (seul à écrire dans `stock_movements`) : verrouille `product_stock`, écrit `stock_avant`, `stock_apres`, `cout_unitaire`, met à jour le cache, dans la transaction de l'appelant (RG-02).
  - `GET /stock` (états avec `stock/stock-rules.ts`), `GET /stock/summary` (valeur totale et par catégorie).
  - Terminé quand : test e2e de deux mouvements concurrents sur le même produit sans perte.

- [x] **S-02 — Mouvements** · API + Web
  - `GET /stock/movements` (filtres produit, type, utilisateur, période ; pagination), `GET /stock/movements/:id`, `POST /stock/movements/:id/reverse` (RG-25 : `MOVEMENT_ALREADY_REVERSED`, `MOVEMENT_NOT_REVERSIBLE`) — STK-03, STK-07, STK-08.
  - Web : écrans Mouvements et Détail du mouvement.

- [x] **S-03 — Sorties et corrections** · API + Web
  - `POST /stock/exits`, `POST /stock/corrections` (quantité comptée → écart) ; motifs neutres et précision pour « Autre » (RG-24, `REASON_INVALID`) — STK-02, STK-05.
  - Web : écran Sortie hors vente (perte estimée en GNF) et correction depuis la fiche produit.

- [x] **S-04 — Écran Stock et « À commander »** · API + Web
  - `GET /stock/reorder` : sous le seuil, groupé par fournisseur principal, quantité proposée (`suggestedOrderQuantity`) — STK-01, STK-04, STK-09.
  - Web : écrans Stock (valeur, par catégorie, raccourcis) et À commander.

- [x] **S-05 — Inventaires** · API + Web
  - Module `inventories` (STK-06) : une session en cours à la fois (`INVENTORY_ALREADY_OPEN`), comptages, validation qui fige le théorique et crée les mouvements INVENTAIRE, abandon ; `INVENTORY_CLOSED` après.
  - Web : liste des inventaires et session (recherche ou scan, quantité comptée, écarts, Valider).

- [x] **S-06 — Fournisseurs** · API + Web
  - Module `suppliers` (FRN-01, FRN-02) : liste avec dette, fiche, création, modification, désactivation.
  - Web : écrans Fournisseurs, Fiche, Nouveau ; brancher la liste déroulante fournisseur du formulaire produit.

- [x] **S-07 — Achats** · API + Web
  - `POST /purchases` (numéro ACH-0001, lignes au conditionnement, fournisseur facultatif : fiche, nom libre ou rien — RG-23), paiement initial ; `GET /purchases` (filtres période, fournisseur, état de paiement, état de réception), `GET /purchases/:id` — ACH-01, ACH-02, ACH-05, ACH-07, ACH-08.
  - Web : écrans Achats, Nouvel achat (avertissement doux si non soldé sans fournisseur), Détail d'un achat ; « Créer l'achat » depuis À commander préremplit les lignes.

- [x] **S-08 — Réceptions** · API + Web
  - `POST /purchases/:id/receptions` : lignes reçues (`assertReceivable`, `RECEPTION_EXCEEDS_ORDERED`), frais répartis (`allocateReceptionFees`), date de péremption, mouvements RECEPTION par le `StockLedger`, `cout_revient` des produits, `statut_reception` — ACH-03, ACH-06 ; RG-06, RG-14, RG-22.
  - Web : écran Réceptionner (« Ligne complète » en un geste).
  - Terminé quand : test e2e — 10 cartons commandés, 6 puis 4 reçus avec frais : stock, coût de revient et valeur exacts.

- [x] **S-09 — Paiements fournisseurs** · API + Web
  - `POST /purchases/:id/payments`, `POST /suppliers/:id/payments` (montant ≤ reste dû) — ACH-04.

## Étape 4 — Ventes et crédit

- [x] **V-01 — Service de vente** · API
  - Un seul service appelé par `POST /sales` et plus tard par la synchronisation : lignes à la pièce ou au conditionnement (`packaging.ts`), totaux (`sale-totals.ts`), remise plafonnée (le propriétaire peut dépasser), numéro A1-000042, mouvements VENTE par le `StockLedger` au coût de revient du moment (RG-04 à RG-12, RG-21).

- [x] **V-02 — Écran Vendre et Encaisser** · Web
  - Panier (pièce ou carton, quantités décimales selon l'unité), écriture dans Dexie et la file d'attente en une transaction, paiement partagé, monnaie, client pour le crédit.

- [x] **V-03 — Reçu** · API + Web
  - Reçu avec QR code de la vente, impression, PDF, partage WhatsApp ; `GET /sales/by-number/:numero`.

- [x] **V-04 — Clients et dettes** · API + Web
  - Module `customers` (CLI-01 à CLI-04) : liste avec dettes, fiche, création (aussi par le vendeur pendant une vente), modification, désactivation, remboursement (RG-19).

- [x] **V-05 — Ventes du jour et annulation** · API + Web
  - Liste du jour avec recherche et scan (produit ou QR du reçu) — HIS-01 ; annulation par l'admin avec motif, stock rendu, dette annulée (RG-11).

- [x] **V-06 — Historique des ventes** · API + Web
  - `GET /sales` (périodes, filtres, tri, pagination, résumé), `GET /sales/export` (PDF, Excel) — HIS-02, HIS-03.

- [x] **V-07 — Ventes à vérifier** · API + Web
  - Module `anomalies` (OFF-03) et liste des ventes à vérifier : accepter, corriger le stock, annuler.

## Étape 5 — Hors ligne

- [x] **O-01 — Envoi des opérations** · API — `POST /sync/push`, idempotent par `op_id` (SYN-01 à SYN-15), réutilise les services existants.
- [x] **O-02 — Réception des changements** · API — `GET /sync/pull` avec `change_seq` (migration éditée à la main).
- [x] **O-03 — Moteur de synchronisation** · Web — envoi en arrière-plan, nouvelles tentatives, écran Synchronisation, connexion hors ligne (7 jours), opérations admin hors ligne.
- [x] **O-04 — Tests de coupure** · API + Web — une journée de ventes hors ligne sur deux appareils : 0 perte, 0 doublon.

## Étape 6 — Dépenses, rapports, mise en service

- [x] **D-01 — Dépenses** · API + Web — dépenses et catégories de dépenses ; modifier, annuler avec motif.
- [x] **D-02 — Accueil et rapports** · API + Web — Accueil admin (ventes, encaissé, bénéfice estimé, à surveiller) ; rapports ventes, stock (valeur, pertes par motif, produits qui dorment), dépenses, dettes.
- [x] **D-03 — Exports** · API — PDF et Excel des rapports.
- [x] **D-04 — Journal d'audit** · API — écrit dans la transaction des opérations sensibles.
- [ ] **D-05 — Mise en service** · API + Web — déploiement (dont la migration sur Neon, reportée de F-01), PWA installable, sauvegardes, test en boutique, formation.
  - Fait : les guides et les scripts (`docs/mise-en-service.md`, `docs/liste-de-controle-ouverture.md`, formations, `npm run sauvegarder`, Dockerfile et `docker-compose.deploy.yml`).
  - Reste à faire (rien n'est déployé) : créer la base Neon et appliquer les migrations dessus (`prisma migrate deploy`) ; louer le serveur et le nom de domaine, régler les `.env` de production ; première mise en ligne et premier administrateur (seed) ; vérifier HTTPS et « Ajouter à l'écran d'accueil » sur un vrai téléphone ; sauvegardes quotidiennes planifiées puis un test de restauration ; test en boutique avec le commerçant (téléphones hors ligne ensemble) ; formation de l'administrateur et des vendeurs.

## Étape 7 — Ajout rapide

- [x] **AJ-01 — Ajout rapide, entrée de stock et coût inconnu** · API + Web (ADR 0011)
  - API : mouvement `ENTREE` (stock de départ, arrivage), `POST /quick-add/products` et `/quick-add/stock`, drapeaux `cout_connu` et `a_completer`, « À compléter », réglage du seuil par défaut, bénéfice sur les seuls coûts connus (`beneficeSurPct`), opérations hors ligne `product.quick-create` et `stock.quick-add`.
  - Web : écran « Ajouter un produit » (option « Plusieurs produits à la suite »), « Ajouter du stock » sur la fiche, « Créer ce produit » pendant une vente, écran « À compléter » et ligne dans « À surveiller », phrase « Calculé sur X % des ventes ».
  - À la mise en ligne : appliquer la migration `20261224120000_ajout_rapide` sur Neon (`prisma migrate deploy`), web d'abord puis API, puis fermer et rouvrir l'application sur les téléphones.

- [x] **SA-01 — Contrôle des saisies** · API + Web (ADR 0012, `docs/reference/regles-saisie.md`)
  - API : catalogue unique `src/common/validation/` (décorateurs par type de champ), nettoyage avant jugement, `VALIDATION_ERROR` avec `details.fields`, sync et import Excel contrôlés, exports sans formule, images vérifiées par leurs octets.
  - Web : catalogue `src/lib/validation/` (mêmes règles), champs qui guident la frappe (`kind` sur `Input`), message sous le champ, erreur de l'API sur le bon champ, fiche produit qui n'envoie que les champs modifiés.
  - Fichier d'exemples commun `docs/reference/regles-saisie.exemples.json` (identique des deux côtés, rejoué par un test de chaque dépôt).

- [x] **PE-01 — Profil de boutique « électronique et électroménager » et suggestions de noms** · API + Web (ADR 0013)
  - API : profils `GENERAL` (listes d’avant, inchangées) et `ELECTRONIQUE` dans `prisma/default-data.ts` ; `SEED_PROFIL` ; colonnes additives `boutiques.profil` et `units.ordre` (migration `20261226120000_profil_boutique`) ; `profil` dans `GET /boutique` et `GET /sync/pull` ; unités triées par `ordre` puis par nom.
  - Web : suggestions de noms (fichier local d’articles courants, recherche sans accents, nom + catégorie remplis) dans « Ajouter un produit », « Créer ce produit » pendant une vente et la série « plusieurs produits à la suite », pour le profil `ELECTRONIQUE` seulement, sans Internet ; puces « Vendu par » dans l’ordre du profil.
  - À la mise en ligne : appliquer la migration sur Neon (`prisma migrate deploy`), puis fermer et rouvrir l’application sur les téléphones. Le client est créé par le seed avec `SEED_PROFIL=ELECTRONIQUE`.

- [x] **MP-01 — Récupération du mot de passe du patron par e-mail** · API + Web (ADR 0014, PRD REC-01 à REC-08)
  - API : colonnes additives `users.email` et `users.email_verified_at`, tables `email_verifications` et `password_reset_tokens` (migration `20261227120000_mot_de_passe_oublie`) ; `MailPort` (adaptateurs `console` et `brevo`) ; `GET`/`POST /auth/me/email` et `/auth/me/email/verification` ; `POST /auth/forgot-password`, `/auth/reset-password/check` et `/auth/reset-password` (publics, limités) ; jeton haché (SHA-256), lien dans le fragment `#jeton=`, `WEB_URL`.
  - Web : carte « E-mail de récupération » (Mon profil), rappel sur l'accueil, « Mot de passe oublié ? », pages publiques `/mot-de-passe-oublie` et `/reinitialiser-mot-de-passe` (`Referrer-Policy: no-referrer`), copie hors ligne de l'ancien mot de passe effacée quand le serveur refuse la session.
  - À la mise en ligne : appliquer la migration sur Neon (`prisma migrate deploy`, additive), configurer Brevo (`mise-en-service.md`, section 3 ter), puis fermer et rouvrir l'application sur les téléphones.

## Décisions à confirmer avec le commerçant

- Quantité proposée dans « À commander » : de quoi remonter à 2 × le seuil (`stock-rules.ts`). À ajuster après essai.
- « Bientôt périmé » : 30 jours avant la date.
