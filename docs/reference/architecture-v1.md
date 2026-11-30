# Architecture technique — Application de gestion de boutique (V1)

Nov 23, 2026 · @FelaDev

## 1. Vue d'ensemble

L'application est une PWA Next.js qui lit et écrit toujours dans sa base locale IndexedDB ; un moteur de synchronisation échange ensuite, via le proxy Next.js, avec l'API NestJS, qui garde la référence dans PostgreSQL. Ce choix rend le hors ligne naturel : l'écran ne dépend jamais directement du réseau.

_(Schéma « architecture V1 · appareil et serveur » : voir la version en ligne du document.)_

Ce document traduit le [PRD V1](https://claude.ai/artifact/VJwYGH3b832vCbKNpZnfUa) en choix techniques. Les codes entre parenthèses (RG-xx, SYN-xx, CPT-xx) renvoient aux règles et stories du PRD.

## 2. Choix techniques (alignés sur SmartSMS)

L'architecture reprend celle de SmartSMS : deux dépôts séparés, une API NestJS en couches avec le pattern repository, et un frontend Next.js organisé par fonctionnalité qui passe par un proxy (BFF). La seule couche ajoutée est le fonctionnement hors ligne.

| Couche                    | Choix                                                                                                               | Origine  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------- |
| API — framework           | NestJS 11, TypeScript strict                                                                                        | SmartSMS |
| API — données             | Prisma 5 + PostgreSQL 17 hébergé sur Neon                                                                           | SmartSMS |
| API — validation          | DTO class-validator + class-transformer, `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`) | SmartSMS |
| API — documentation       | @nestjs/swagger sur `/api/docs`, export `openapi.json`                                                              | SmartSMS |
| API — authentification    | passport-jwt, jeton d'accès 15 min + jeton de renouvellement en rotation, bcrypt                                    | SmartSMS |
| API — configuration       | @nestjs/config avec validation des variables au démarrage                                                           | SmartSMS |
| API — journaux et erreurs | nestjs-pino, Sentry (actif si `SENTRY_DSN` est défini)                                                              | SmartSMS |
| API — sécurité HTTP       | helmet, @nestjs/throttler                                                                                           | SmartSMS |
| API — événements          | @nestjs/event-emitter (journal d'audit, anomalies)                                                                  | SmartSMS |
| API — PDF des rapports    | pdfmake                                                                                                             | SmartSMS |
| API — tests               | Jest (unitaires) + supertest (e2e sur vraie base)                                                                   | SmartSMS |
| Web — framework           | Next.js 16 (App Router), React 19, TypeScript strict, versions épinglées sans `^`                                   | SmartSMS |
| Web — interface           | Tailwind CSS v4, shadcn/ui, lucide-react                                                                            | SmartSMS |
| Web — données serveur     | TanStack Query v5, TanStack Table v8                                                                                | SmartSMS |
| Web — formulaires         | react-hook-form + zod                                                                                               | SmartSMS |
| Web — état                | Zustand (interface), nuqs (filtres dans l'URL)                                                                      | SmartSMS |
| Web — textes              | next-intl (français, prêt pour d'autres langues)                                                                    | SmartSMS |
| Web — contrat API         | openapi-typescript (types générés depuis `openapi.json`)                                                            | SmartSMS |
| Web — tests               | Vitest + Testing Library                                                                                            | SmartSMS |
| Web — hors ligne          | Dexie.js (IndexedDB), Serwist (Service Worker), fake-indexeddb pour les tests                                       | Ajouté   |
| Web — boutique            | @zxing/browser (scan caméra), bwip-js (codes-barres), @react-pdf/renderer (reçus), Playwright (tests hors ligne)    | Ajouté   |
| Outillage                 | ESLint + Prettier + Husky + lint-staged ; npm pour l'API, pnpm pour le web ; Docker                                 | SmartSMS |

**Ce qu'on ne reprend pas de SmartSMS en V1** : Redis et les files BullMQ (aucun envoi en masse ici), WebAuthn, double authentification et connexion Google/Facebook, stockage S3, Storybook, gestion des secrets par SOPS/Infisical. Chacun pourra revenir avec le SaaS.

## 3. Organisation des deux dépôts

Comme SmartSMS, le projet vit dans deux dépôts indépendants : `boutique-api` (NestJS) et `boutique-web` (Next.js). Le contrat entre les deux est le fichier `openapi.json` exporté par l'API, à partir duquel le web génère ses types (`pnpm api:types`).

### 3.1 boutique-api

```
boutique-api/
├── src/
│   ├── main.ts                  # préfixe /api, version v1, ValidationPipe, helmet, Swagger
│   ├── app.module.ts
│   ├── config/                  # env.validation.ts : variables vérifiées au démarrage
│   ├── prisma/                  # PrismaModule (@Global) + PrismaService
│   ├── common/
│   │   ├── guards/              # JwtAuthGuard, PermissionGuard
│   │   ├── decorators/          # @CurrentUser, @Public, @RequirePermission
│   │   ├── filters/             # AllExceptionsFilter → { success: false, error }
│   │   ├── interceptors/        # ResponseInterceptor → { success: true, data, meta }
│   │   ├── errors/              # AppException + ErrorCode (registre des codes)
│   │   ├── dto/                 # PaginationQueryDto
│   │   ├── pagination/          # PaginatedResult
│   │   ├── access/              # requireBoutiqueId : contexte boutique obligatoire
│   │   ├── logger/              # Pino
│   │   ├── swagger/             # configuration de la documentation
│   │   └── migrations/          # refuse de démarrer si une migration manque
│   ├── types/                   # AuthenticatedUser et types par domaine
│   └── modules/
│       ├── health/
│       ├── auth/  users/  devices/  boutique/
│       ├── categories/  products/  stock/
│       ├── sales/  customers/
│       ├── suppliers/  purchases/  expenses/
│       └── reports/  sync/  anomalies/  audit-logs/
├── prisma/                      # schema.prisma, migrations/, seed.ts
├── test/                        # e2e : *.e2e-spec.ts, jest-e2e.json
├── tools/eslint-rules/          # règle require-boutique-id-filter
├── scripts/                     # export-openapi.ts
├── docs/                        # architecture, coding-rules, error-codes, adr/
├── docker-compose.dev.yml       # PostgreSQL en local
├── Dockerfile, docker-compose.deploy.yml
├── .env.example, .nvmrc, CLAUDE.md
└── package.json                 # npm
```

**Anatomie d'un module** (exemple : `sales`). Chaque module métier suit exactement ce découpage, repris du module `contacts` de SmartSMS :

```
src/modules/sales/
├── sales.module.ts
├── sales.controller.ts                   # routes, @RequirePermission, décorateurs Swagger
├── sales.controller.permissions.spec.ts  # chaque route exige la bonne permission
├── sales.service.ts                      # règles métier, jamais Prisma directement
├── sales.service.spec.ts                 # repository simulé
├── sale-totals.ts                        # calculs purs : total, monnaie, reste dû
├── sale-totals.spec.ts
├── dto/
│   ├── create-sale.dto.ts                # class-validator + @ApiProperty
│   ├── cancel-sale.dto.ts
│   ├── list-sales-query.dto.ts           # étend PaginationQueryDto
│   └── sale-response.dto.ts              # forme exacte renvoyée, rien de plus
└── repositories/
    ├── sales-repository.interface.ts     # port : ISalesRepository + SALES_REPOSITORY
    ├── prisma-sales.repository.ts        # adapter : seule classe qui touche Prisma
    └── prisma-sales.repository.spec.ts
```

Le service dépend de l'interface `ISalesRepository`, injectée par le jeton `SALES_REPOSITORY`. On peut ainsi tester les règles métier sans base de données, et le module de synchronisation appelle les mêmes services que les routes HTTP.

### 3.2 boutique-web

```
boutique-web/
├── src/
│   ├── app/
│   │   ├── (public)/connexion/
│   │   ├── (app)/                   # écrans connectés, dans l'AppShell
│   │   │   ├── accueil/ vente/ ventes/ produits/ categories/ stock/
│   │   │   ├── clients/ fournisseurs/ achats/ depenses/ rapports/
│   │   │   └── synchronisation/ reglages/
│   │   ├── api/[...chemin]/route.ts # proxy BFF vers l'API
│   │   ├── api/login/ api/logout/   # pose et efface les cookies de session
│   │   ├── layout.tsx, providers.tsx, manifest.ts
│   │   └── sw.ts                    # Service Worker (Serwist)
│   ├── components/
│   │   ├── ui/                      # primitives shadcn
│   │   ├── shared/                  # DataTable, MontantGNF, IndicateurConnexion…
│   │   └── layout/                  # AppShell, menu selon le rôle
│   ├── features/                    # un dossier par domaine métier
│   │   └── sales/
│   │       ├── api/                 # schémas zod, hooks (TanStack Query ou Dexie)
│   │       ├── components/          # PosScreen.tsx, Panier.tsx, PaiementSheet.tsx…
│   │       ├── hooks/
│   │       └── lib/
│   ├── lib/
│   │   ├── api/                     # client HTTP, query-keys.ts, generated.ts
│   │   ├── auth/                    # cookies, session, permissions, renouvellement
│   │   ├── offline/                 # base Dexie, file d'attente, moteur de sync
│   │   ├── barcode/                 # lecteur clavier, caméra, EAN-13
│   │   └── format/                  # GNF, dates, téléphones +224
│   ├── config/                      # navigation, registre des statuts
│   ├── stores/                      # Zustand : panier, appareil
│   ├── i18n/                        # next-intl (textes dans messages/fr.json)
│   ├── proxy.ts                     # (ex-middleware, Next 16) renvoie vers /connexion sans session
│   └── test/                        # utilitaires de test partagés
├── docs/                            # architecture, coding-rules, adr/
├── Dockerfile, docker-compose.deploy.yml
├── .env.example, CLAUDE.md
└── package.json                     # pnpm, versions épinglées
```

**Un dossier `features/x` n'importe jamais depuis `features/y`.** Ce qui est partagé remonte dans `components/shared/` ou `lib/`, et ESLint le vérifie (`import/no-restricted-paths`). C'est la règle de SmartSMS qui garde le code découplé quand il grossit.

## 4. Modèle de données

29 tables. Toutes les tables métier portent `boutique_id` (RG-20), et toutes les données créées par un appareil ont un identifiant UUID généré par cet appareil. Le stock est tenu dans l'**unité de base** de chaque produit ; un conditionnement n'est qu'un multiplicateur (RG-21).

**Conventions**

- Identifiants : UUID v7 (triés dans le temps), générés côté client pour tout ce qui peut être créé hors ligne.
- Montants : `BIGINT` en GNF (pas de centimes). Transmis en nombre JSON, sûr jusqu'à 9 × 10^15.
- Quantités : `NUMERIC(12,3)`, décimales acceptées seulement pour kg et litre (RG-17).
- Chaque table a `created_at`, `updated_at` ; les tables synchronisées ont aussi `device_id`, `user_id` et `occurred_at` (heure réelle de l'opération sur l'appareil).
- Rien n'est supprimé : `actif = false` pour les référentiels, `statut = ANNULEE` pour les ventes.
- Le stock n'est jamais écrit directement : il est la somme de `stock_movements` (RG-02). La table `product_stock` en garde le total, mis à jour dans la même transaction que chaque mouvement, pour des lectures rapides.

**Tables**

| Domaine         | Table                      | Champs principaux                                                                                                                                                                                | Relations et contraintes                                                                       |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Boutique        | `boutiques`                | nom, adresse, téléphone, logo, message\_recu, plafond\_remise\_pct                                                                                                                               | Une seule ligne en V1                                                                          |
| Comptes         | `users`                    | nom, identifiant, password\_hash, role (ADMIN, VENDEUR), actif, doit\_changer\_mdp                                                                                                               | Identifiant unique sur la plateforme                                                           |
| Comptes         | `devices`                  | code (A1, A2…), nom, actif, revoque\_le, dernier\_sync\_at, dernier\_numero\_recu                                                                                                                | Code unique par boutique                                                                       |
| Comptes         | `user_sessions`            | user\_id, device\_id, refresh\_hash, expire\_at, revoque\_at, dernier\_usage\_at                                                                                                                 | Jeton de renouvellement haché, changé à chaque usage                                           |
| Catalogue       | `units`                    | code, nom, decimale (booléen)                                                                                                                                                                    | 15 unités créées avec la boutique, plus celles de l'admin ; `decimale` autorise 2,5 kg (RG-17) |
| Catalogue       | `categories`               | nom, actif                                                                                                                                                                                       | Nom unique par boutique                                                                        |
| Catalogue       | `products`                 | category\_id, unit\_id, supplier\_id (facultatif), nom, prix\_vente, prix\_achat, cout\_revient, seuil\_alerte, date\_peremption, code\_barres, code\_interne, actif, version                    | Code-barres unique parmi les produits actifs (index partiel)                                   |
| Catalogue       | `product_packagings`       | product\_id, nom (Carton, Pack…), quantite\_base, prix\_vente (facultatif), code\_barres (facultatif), actif                                                                                     | quantite\_base entier > 1 ; nom unique par produit (RG-21)                                     |
| Catalogue       | `product_price_history`    | product\_id, packaging\_id, prix\_vente, prix\_achat, user\_id                                                                                                                                   | Une ligne par changement de prix                                                               |
| Stock           | `stock_movements`          | product\_id, type, quantite (signée, unité de base), stock\_avant, stock\_apres, cout\_unitaire, motif, precision, ref\_type, ref\_id, annule\_mouvement\_id, supplier\_id, user\_id, device\_id | Jamais modifié ni supprimé ; un mouvement n'est annulé qu'une fois (RG-25)                     |
| Stock           | `product_stock`            | product\_id, quantite                                                                                                                                                                            | Cache du total des mouvements                                                                  |
| Stock           | `inventories`              | numero (INV-003), statut (EN\_COURS, VALIDE, ABANDONNE), note, valide\_par, valide\_le                                                                                                           | Une session validée ne change plus                                                             |
| Stock           | `inventory_items`          | inventory\_id, product\_id, quantite\_theorique, quantite\_comptee, ecart, valeur\_ecart                                                                                                         | Un produit une fois par session                                                                |
| Ventes          | `sales`                    | numero, customer\_id, statut, sous\_total, remise, total, montant\_regle, monnaie\_rendue, reste\_du, annulation (date, user, motif)                                                             | Numéro unique par boutique                                                                     |
| Ventes          | `sale_items`               | sale\_id, product\_id, packaging\_id, nom\_produit, libelle\_conditionnement, quantite\_saisie, quantite (unité de base), prix\_unitaire\_saisi, cout\_unitaire, total\_ligne                    | Prix et coût figés au moment de la vente (RG-05)                                               |
| Ventes          | `sale_payments`            | sale\_id, moyen (ESPECES, ORANGE\_MONEY, MTN\_MOMO), montant, reference                                                                                                                          | Somme ≤ total de la vente                                                                      |
| Clients         | `customers`                | nom, telephone, quartier, adresse, observations, actif                                                                                                                                           | Téléphone en doublon signalé, pas bloqué                                                       |
| Clients         | `customer_payments`        | customer\_id, montant, moyen, reference                                                                                                                                                          | Remboursements de dette                                                                        |
| Achats          | `suppliers`                | nom, contact, telephone, quartier, adresse, email, actif                                                                                                                                         | —                                                                                              |
| Achats          | `purchases`                | numero (ACH-0012), supplier\_id, fournisseur\_libre, date, total\_marchandise, statut\_reception (EN\_ATTENTE, PARTIEL, RECU), notes                                                             | Fournisseur facultatif (RG-23)                                                                 |
| Achats          | `purchase_items`           | purchase\_id, product\_id, packaging\_id, nb\_conditionnements, quantite\_base\_par\_cond, quantite (unité de base), quantite\_recue, cout\_total, cout\_unitaire                                | quantite\_recue ≤ quantite (RG-14)                                                             |
| Achats          | `purchase_receptions`      | purchase\_id, date, frais, user\_id, device\_id                                                                                                                                                  | Une par réception ; les frais sont répartis sur ses lignes (RG-22)                             |
| Achats          | `purchase_reception_items` | reception\_id, purchase\_item\_id, product\_id, quantite, date\_peremption, cout\_revient\_unitaire                                                                                              | Crée un mouvement RECEPTION                                                                    |
| Achats          | `supplier_payments`        | supplier\_id, purchase\_id, montant, moyen                                                                                                                                                       | Inclut le paiement fait au moment de l'achat                                                   |
| Dépenses        | `expense_categories`       | nom, actif                                                                                                                                                                                       | 8 catégories créées avec la boutique                                                           |
| Dépenses        | `expenses`                 | category\_id, montant, moyen, date, description, annulee\_le, motif\_annulation                                                                                                                  | Annulée, jamais supprimée                                                                      |
| Synchronisation | `sync_operations`          | op\_id, device\_id, type, entity\_id, payload, statut, erreur, recu\_at                                                                                                                          | op\_id unique : garantit l'idempotence                                                         |
| Contrôle        | `anomalies`                | type, entity\_type, entity\_id, message, resolu, resolu\_par                                                                                                                                     | Ventes et paiements « à vérifier »                                                             |
| Contrôle        | `audit_logs`               | user\_id, device\_id, action, entity\_type, entity\_id, avant, apres                                                                                                                             | Journal des opérations importantes                                                             |

**Types et motifs de mouvement.** `type` : VENTE, ANNULATION\_VENTE, RECEPTION, SORTIE, CORRECTION, INVENTAIRE, ANNULATION\_MOUVEMENT. `motif` (RG-24) : PRODUIT\_ENDOMMAGE, DATE\_DEPASSEE, PRODUIT\_MANQUANT, CONSOMMATION\_BOUTIQUE, RETOUR\_FOURNISSEUR, ERREUR\_SAISIE, COMPTAGE, AUTRE (`precision` obligatoire).

**Soldes calculés, jamais stockés**

- Dette d'un client = somme des `reste_du` de ses ventes non annulées − somme de ses `customer_payments`.
- Dette envers un fournisseur = somme des `total_marchandise` de ses achats − somme de ses `supplier_payments`. Les frais de réception payés à un transporteur sont hors dette fournisseur.
- Encaissé sur une période (RG-09) = `sale_payments` des ventes non annulées + `customer_payments` de la période.
- Coût de revient d'une ligne reçue = `cout_unitaire` + part des frais de la réception, répartie au prorata de la valeur des lignes. `products.cout_revient` prend la valeur de la dernière réception (RG-06).
- Valeur du stock = Σ `product_stock.quantite` (si > 0) × `products.cout_revient`.
- Bientôt périmé = produit en stock dont une `purchase_reception_items.date_peremption` (ou `products.date_peremption`) tombe dans les 30 jours.

Calculer les soldes à partir des opérations évite qu'un solde stocké devienne faux après une synchronisation.

## 5. API REST

L'API expose environ 50 routes sous `/api/v1` (versionnage par URI, comme SmartSMS) et répond toujours avec la même enveloppe. Le frontend lit `success` en premier, puis `data` ou `error`.

**Contrat de réponse** (`ResponseInterceptor` et `AllExceptionsFilter` globaux)

```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 134, "totalPages": 7 }
}
```

```json
{
  "success": false,
  "error": {
    "statusCode": 409,
    "code": "BARCODE_ALREADY_USED",
    "message": "Ce code-barres est déjà utilisé par « Savon Lux 125 g ».",
    "details": { "productId": "0193a1f2-…" },
    "path": "/api/v1/products",
    "timestamp": "2026-11-23T10:42:05.000Z"
  }
}
```

- Une erreur 5xx inattendue renvoie toujours « Erreur interne du serveur », sans détail technique. Elle est écrite dans les journaux Pino et envoyée à Sentry.
- `code` n'existe que lorsque l'interface peut réagir autrement grâce à lui. Les codes sont définis dans un registre unique (`common/errors/error-code.ts`) et levés avec `AppException`. Le message, lui, est écrit là où l'erreur se produit, avec ses chiffres.

| Code                           | Statut | L'interface réagit par…                           |
| ------------------------------ | ------ | ------------------------------------------------- |
| `BARCODE_ALREADY_USED`         | 409    | Lien vers le produit qui porte déjà le code       |
| `DISCOUNT_ABOVE_LIMIT`         | 403    | Rappel du plafond de remise autorisé              |
| `SALE_ALREADY_CANCELLED`       | 409    | Rafraîchit la vente au lieu d'afficher une erreur |
| `PAYMENT_EXCEEDS_DEBT`         | 422    | Propose le montant dû exact                       |
| `SUPPLIER_REQUIRED_FOR_CREDIT` | 422    | Ouvre le choix du fournisseur                     |
| `DEVICE_NOT_REGISTERED`        | 403    | Propose d'enregistrer l'appareil (admin)          |
| `LOGIN_TEMPORARILY_LOCKED`     | 429    | Affiche le temps d'attente (`details.retryAfter`) |
| `MUST_CHANGE_PASSWORD`         | 403    | Ouvre l'écran de changement de mot de passe       |

**Routes par module**

| Module      | Routes principales                                                                                                                                                                                                                      | Profil                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| auth        | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/change-password`, `GET /auth/me`                                                                                                                             | Tous                                                      |
| users       | `GET/POST /users`, `PATCH /users/:id`, `POST /users/:id/reset-password`                                                                                                                                                                 | Admin                                                     |
| devices     | `POST /devices`, `GET /devices`, `PATCH /devices/:id`, `POST /devices/:id/revoke`                                                                                                                                                       | Admin                                                     |
| boutique    | `GET /boutique`, `PATCH /boutique`                                                                                                                                                                                                      | Lecture tous, modification admin                          |
| units       | `GET/POST /units`, `PATCH /units/:id`                                                                                                                                                                                                   | Lecture tous, écriture admin                              |
| categories  | `GET/POST /categories`, `PATCH /categories/:id`                                                                                                                                                                                         | Lecture tous, écriture admin                              |
| products    | `GET /products`, `GET /products/:id`, `GET /products/by-barcode/:code` (produit ou conditionnement), `POST /products`, `PATCH /products/:id`, `PUT /products/:id/packagings`, `POST /products/import`, `GET /products/:id/labels`       | Lecture tous (sans coûts pour le vendeur), écriture admin |
| stock       | `GET /stock`, `GET /stock/summary` (valeur, par catégorie), `GET /stock/reorder` (à commander), `GET /stock/movements`, `GET /stock/movements/:id`, `POST /stock/movements/:id/reverse`, `POST /stock/exits`, `POST /stock/corrections` | Admin                                                     |
| inventories | `GET/POST /inventories`, `GET /inventories/:id`, `PUT /inventories/:id/items/:productId`, `DELETE /inventories/:id/items/:productId`, `POST /inventories/:id/validate`, `POST /inventories/:id/abandon`                                 | Admin                                                     |
| sales       | `GET /sales` (filtres, résumé), `GET /sales/:id`, `GET /sales/by-number/:numero`, `POST /sales`, `POST /sales/:id/cancel`, `GET /sales/export`                                                                                          | Vendeur : ses ventes ; admin : toutes                     |
| customers   | `GET/POST /customers`, `PATCH /customers/:id`, `GET /customers/:id`, `POST /customers/:id/payments`                                                                                                                                     | Création tous ; reste admin                               |
| suppliers   | `GET/POST /suppliers`, `GET /suppliers/:id`, `PATCH /suppliers/:id`, `POST /suppliers/:id/payments`                                                                                                                                     | Admin                                                     |
| purchases   | `GET/POST /purchases`, `GET /purchases/:id`, `POST /purchases/:id/receptions`, `POST /purchases/:id/payments`                                                                                                                           | Admin                                                     |
| expenses    | `GET/POST /expenses`, `PATCH /expenses/:id`, `POST /expenses/:id/cancel`, `GET/POST /expense-categories`, `PATCH /expense-categories/:id`                                                                                               | Admin                                                     |
| reports     | `GET /reports/dashboard`, `/reports/sales`, `/reports/top-products`, `/reports/stock` (valeur, pertes par motif, produits qui dorment), `/reports/expenses`, `/reports/debts`, \`?format=pdf                                            | xlsx\`                                                    |
| sync        | `POST /sync/push`, `GET /sync/pull`                                                                                                                                                                                                     | Tous, selon permissions                                   |
| anomalies   | `GET /anomalies`, `PATCH /anomalies/:id/resolve`                                                                                                                                                                                        | Admin                                                     |
| health      | `GET /api/health` (hors versionnage)                                                                                                                                                                                                    | Public                                                    |

**Règles communes**

- Chemins en anglais, au pluriel, en kebab-case. Le verbe suit le sens REST : `GET` lecture, `POST` création ou action, `PATCH` modification partielle.
- Listes : `PaginationQueryDto` (`page` à partir de 1, `limit` 20 par défaut et 100 au maximum, `sortBy`, `sortOrder`) et `PaginatedResult`, qui remplit `meta`. Seul `GET /sync/pull` utilise un curseur.
- Chaque DTO naît avec ses décorateurs Swagger (`@ApiProperty`). Chaque route renvoie un DTO de réponse explicite : on ne renvoie jamais un modèle Prisma brut, pour ne pas faire fuir de champ comme `prix_achat`.
- Toute route de création accepte un `id` UUID fourni par l'appareil. Un second envoi avec le même identifiant renvoie le résultat du premier, sans doublon.
- `npm run openapi:export` produit `openapi.json` ; le web le recopie et régénère ses types avec `pnpm api:types`.

## 6. Synchronisation hors ligne

L'appareil envoie d'abord ses opérations (push), puis récupère les changements du serveur (pull). L'identifiant unique de chaque opération garantit qu'elle n'est jamais appliquée deux fois.

_(Schéma « échange de synchronisation · envoi puis réception » : voir la version en ligne du document.)_

Le même échange sert en ligne : une vente faite avec du réseau part tout de suite par ce chemin, ce qui évite d'avoir deux codes différents à maintenir.

**Format d'une opération**

```json
{
  "op_id": "0193a1f2-7c4e-7b1a-9f00-5d2c8e1a4b10",
  "type": "sale.create",
  "entity_id": "0193a1f2-7c4d-7e55-8a3b-11f0c9d2e7aa",
  "device_id": "0192ff00-1a2b-7c3d-8e4f-000000000a01",
  "user_id": "0192ff00-1a2b-7c3d-8e4f-0000000000b7",
  "occurred_at": "2026-11-23T10:42:05Z",
  "payload": { "numero": "A1-000042", "items": [], "payments": [] }
}
```

**Types d'opérations**

| Type                                  | Qui   | Conflits possibles                                                   |
| ------------------------------------- | ----- | -------------------------------------------------------------------- |
| `sale.create`                         | Tous  | Stock négatif, prix différent, produit désactivé → anomalie (SYN-07) |
| `customer.create`                     | Tous  | Téléphone en doublon → anomalie                                      |
| `sale.cancel`                         | Admin | Vente déjà annulée → ignorée sans erreur                             |
| `customer.payment`                    | Admin | Dette négative → anomalie (SYN-12)                                   |
| `product.create`, `product.update`    | Admin | Code-barres pris, modification concurrente (SYN-13, SYN-14)          |
| `stock.correction`, `expense.create`  | Admin | Aucun (SYN-15)                                                       |
| `purchase.create`, `purchase.receive` | Admin | Aucun (SYN-15)                                                       |
| `supplier.payment`                    | Admin | Dette négative → anomalie (SYN-12)                                   |

**Règles du moteur**

- **Ordre** : les opérations partent dans leur ordre de création. Une vente à un client créé hors ligne arrive toujours après la création de ce client.
- **Déclenchement** : au retour du réseau, au démarrage, toutes les 30 secondes si la file n'est pas vide, et par le bouton « Réessayer ». Après un échec réseau, attente croissante : 5 s, 30 s, 2 min, puis 10 min.
- **Côté serveur** : chaque opération a sa propre transaction, qui commence par l'insertion dans `sync_operations`. Si `op_id` existe déjà, le serveur renvoie le résultat enregistré sans rien refaire.
- **Rejet** : une opération refusée définitivement (droit manquant, compte désactivé, données invalides) reste dans la file avec l'état « erreur » et apparaît à l'admin. Une vente n'est jamais perdue en silence.
- **Réception (pull)** : chaque table synchronisée a une colonne `change_seq` alimentée par une séquence PostgreSQL à chaque modification. Le pull renvoie les lignes dont `change_seq` dépasse le curseur de l'appareil, par pages de 500.
- **Stock** : après un pull, le stock local = stock du serveur + mouvements locaux encore en attente.
- **Heure** : les rapports utilisent `occurred_at` (heure de l'appareil). Si l'horloge de l'appareil s'écarte de plus de 10 minutes de celle du serveur, l'admin est averti.

## 7. Authentification, permissions et sécurité

Le navigateur n'appelle jamais l'API directement : il passe par le proxy Next.js (`app/api/[...chemin]`), qui garde les jetons dans des cookies `httpOnly`. C'est le modèle de SmartSMS : un script malveillant dans la page ne peut pas voler un jeton, et l'API n'est pas exposée sur Internet.

**Connexion et appels**

1. L'écran de connexion envoie identifiant, mot de passe et `device_id` à `POST /api/login` (Next.js), qui appelle `POST /api/v1/auth/login`.
2. L'API vérifie le mot de passe (bcrypt), le compte et l'appareil, ouvre une ligne dans `user_sessions` et renvoie un jeton d'accès (15 minutes) et un jeton de renouvellement (30 jours).
3. Next.js range les deux jetons dans des cookies `httpOnly`, `Secure`, `SameSite=Lax` (`boutique_token`, `boutique_refresh`). Le JavaScript de la page ne les voit jamais.
4. Ensuite, chaque appel `/api/…` passe par le proxy, qui ajoute l'en-tête `Authorization: Bearer` et relaie vers l'API.
5. Sur un `401`, le proxy appelle `POST /auth/refresh` une seule fois, pose les nouveaux cookies et rejoue l'appel. Plusieurs appels simultanés partagent un seul renouvellement (`lib/auth/refresh-session.ts`). Si le renouvellement échoue, l'écran renvoie vers `/connexion?expire=1`.
6. **Rotation** : chaque renouvellement remplace le jeton. Si un ancien jeton déjà utilisé se présente, toute la session est révoquée : c'est le signe d'un vol.

**Connexion hors ligne (SYN-05)**

- À chaque connexion en ligne réussie, l'appareil garde dans IndexedDB l'utilisateur, son rôle et une empreinte de son mot de passe calculée localement, avec un sel propre à l'appareil.
- Hors ligne, la connexion compare le mot de passe à cette empreinte, si la dernière connexion en ligne date de moins de 7 jours.
- Au retour du réseau, si la session serveur a expiré, le moteur de sync reçoit un `401` : l'utilisateur se reconnecte, et les opérations restent dans la file en attendant.

**Utilisateur courant et permissions** (repris de SmartSMS)

- `JwtStrategy` résout l'utilisateur une seule fois par requête : `AuthenticatedUser { userId, sessionId, boutiqueId, role, deviceId }`, lu par `@CurrentUser()`. Un service ne recharge jamais l'utilisateur depuis la base.
- `JwtAuthGuard` et `PermissionGuard` sont globaux. Seules les routes marquées `@Public()` y échappent : connexion, renouvellement, santé.
- Les permissions sont définies dans un catalogue unique (`permission-catalog.ts`) : `sales.create`, `sales.cancel`, `products.write`, `reports.read`… Le type `PermissionKey` en est dérivé, donc `@RequirePermission('sales.cancle')` ne compile pas.
- En V1, chaque rôle a une liste fixe de permissions. Ajouter gérant, caissier ou magasinier reviendra à ajouter une liste. Le web lit la même liste (`GET /auth/me`) pour cacher les actions interdites, mais seul le serveur décide.

**Isolation par boutique et écritures sûres**

- Toute requête d'un repository filtre sur `boutiqueId`. Une règle ESLint du projet, `require-boutique-id-filter`, inspirée de `require-client-id-filter` de SmartSMS, signale dans `*.repository.ts` toute requête Prisma sans ce filtre.
- Les écritures sensibles portent une condition sur l'état, pour éviter qu'une action soit faite deux fois. Exemple : l'annulation est un `updateMany` avec la condition `{ id, boutiqueId, statut: 'VALIDEE' }` ; 0 ligne modifiée donne `SALE_ALREADY_CANCELLED`.
- Le modèle Prisma n'est jamais renvoyé tel quel : les DTO de réponse choisissent les champs, et `prix_achat` n'existe pas dans la réponse produit d'un vendeur.

**Autres mesures**

- helmet, `ThrottlerGuard` global (100 requêtes par minute) et plafond plus bas sur `/auth/login`. Après 5 échecs, le compte est bloqué 10 minutes (`LOGIN_TEMPORARILY_LOCKED`).
- Le journal d'audit est écrit dans la même transaction que l'opération (vente, annulation, correction, changement de prix, comptes).
- On ne journalise jamais le corps d'une requête de connexion ni un jeton. Aucun secret dans le dépôt : seul `.env.example` est versionné, sans valeurs.

## 8. Frontend : PWA, stockage local, scan, impression

Le web reprend la couche de données de SmartSMS (client HTTP unique, clés de cache centralisées, validation zod à la frontière) et lui ajoute une base locale pour les écrans qui doivent marcher sans réseau.

**Deux chemins pour les données**

| Données                | Chemin                                                                                                         | Exemples                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Utilisables hors ligne | Hooks Dexie (`useLiveQuery`) dans `features/x/api`, écritures par `lib/offline` (base locale + file d'attente) | Catalogue, vente, panier, clients, ventes du jour, opérations admin hors ligne |
| En ligne seulement     | Hooks TanStack Query → `lib/api/client` → proxy `/api/…`                                                       | Rapports, tableau de bord, comptes, appareils, anomalies                       |

**Règles reprises de SmartSMS**

- Un seul client HTTP (`lib/api/client.ts`) : aucun `fetch` dispersé dans les composants. Il lit l'enveloppe `{ success, data, meta }` et transforme `error.code` en erreur typée.
- Toutes les clés TanStack Query viennent de `lib/api/query-keys.ts`. Jamais de tableau de clé écrit à la main dans un composant : c'est la première cause de cache qui ne se rafraîchit pas.
- Chaque réponse est validée par un schéma zod dans `features/x/api/schemas.ts`. Les erreurs de validation renvoyées par l'API sont reportées sur les champs du formulaire (`lib/api/form-errors.ts`).
- Les filtres des listes vivent dans l'URL (nuqs) : un rechargement ou un lien partagé garde la même vue.
- Les montants passent tous par `lib/format` : `125 000 GNF`, dates `jj/mm/aaaa`, téléphones `+224 6xx xx xx xx`.

**Base locale (Dexie)**

| Table locale                           | Contenu                                                                        | Source                   |
| -------------------------------------- | ------------------------------------------------------------------------------ | ------------------------ |
| `products`, `categories`               | Catalogue actif, sans prix d'achat pour un vendeur                             | Reçu du serveur (pull)   |
| `stock`                                | Quantité par produit, ajustée localement après chaque vente                    | Pull + mouvements locaux |
| `customers`, `suppliers`               | Fiches (fournisseurs seulement pour l'admin)                                   | Pull + créations locales |
| `sales`, `sale_items`, `sale_payments` | Ventes de l'appareil des 30 derniers jours                                     | Créées localement        |
| `outbox`                               | Opérations à envoyer : id, type, payload, statut, tentatives, erreur           | Créées localement        |
| `session`                              | Utilisateur, rôle, empreinte hors ligne, code appareil, dernier numéro de reçu | Connexion                |
| `meta`                                 | Curseur de synchronisation, date du dernier pull                               | Moteur de sync           |

Une vente validée est écrite en **une seule transaction Dexie** : la vente, ses lignes, ses paiements, la baisse du stock local et l'opération dans `outbox`. Si une partie échoue, rien n'est écrit.

**Service Worker (Serwist)**

- Mise en cache au premier chargement de toutes les pages et ressources de l'application (précache), pour un démarrage sans réseau.
- Les appels `/api/*` ne sont pas mis en cache par le Service Worker : les données passent par Dexie.
- Nouvelle version détectée → bandeau « Mise à jour disponible » ; elle s'applique seulement quand la file d'attente est vide.
- Au démarrage, demande de stockage persistant (`navigator.storage.persist()`) pour que le navigateur n'efface pas les données (SYN-09).

**Lecture des codes-barres**

- Lecteur USB/Bluetooth : un écouteur clavier global sur l'écran de vente détecte une suite de caractères tapés en moins de 50 ms chacun et terminée par Entrée. Le champ de recherche n'a pas besoin d'avoir le focus.
- Caméra : @zxing/browser, formats EAN-13, EAN-8, UPC-A, Code 128. Bip et vibration à chaque lecture.
- Recherche du code dans la table locale `products` (index sur `code_barres`), donc instantanée et hors ligne.
- Codes internes : EAN-13 commençant par `2`, généré par le serveur (ou localement pour un produit créé hors ligne, avec le code appareil dans les chiffres pour éviter les doublons).

**Reçus et impression**

- Numéro de reçu attribué localement : `<code appareil>-<compteur>` (RG-18), le compteur étant gardé dans `session`.
- PDF généré dans le navigateur (@react-pdf/renderer), en format A4 ou ticket 58/80 mm.
- Impression par la boîte d'impression du navigateur, avec une feuille de style dédiée aux tickets.
- Partage : Web Share API avec le fichier PDF quand le téléphone le permet ; sinon lien `wa.me` avec le reçu en texte.

## 9. Déploiement, environnements et sauvegardes

Un seul serveur VPS suffit pour la V1. Comme pour SmartSMS, Next.js tourne en **serveur Node** (pas en fichiers statiques), car le proxy et les cookies de session en dépendent. L'API n'est joignable que par Next.js, sur le réseau interne Docker.

| Élément              | Choix V1                                                                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Serveur              | VPS 2 vCPU, 4 Go RAM, 80 Go SSD (hébergeur à choisir, question ouverte du PRD)                                                                                                                     |
| Conteneurs           | `docker-compose.deploy.yml` : `web` (Next.js, port 3000), `api` (NestJS, réseau interne seulement), `proxy` (Caddy)                                                                                |
| Domaine              | `app.<domaine>` vers `web` uniquement. Aucune route publique vers l'API                                                                                                                            |
| HTTPS                | Caddy, certificat Let's Encrypt renouvelé automatiquement                                                                                                                                          |
| Développement local  | API : `docker-compose.dev.yml` (PostgreSQL) + `npm run start:dev` ; web : `pnpm dev` (port 3011) avec `BACKEND_URL=http://localhost:3010`                                                          |
| Environnements       | `local`, `staging` (Swagger visible) et `production` (Swagger masqué)                                                                                                                              |
| Intégration continue | Par dépôt, comme SmartSMS : lint (avec les règles du projet) → vérification des types → tests unitaires → tests e2e sur PostgreSQL → image Docker → déploiement. GitLab CI ou GitHub Actions       |
| Migrations           | `prisma migrate deploy` avant le démarrage de l'API, qui refuse de démarrer s'il en manque une                                                                                                     |
| Secrets              | `.env` sur le serveur, jamais versionné ; `.env.example` sans valeurs dans chaque dépôt ; variables validées au démarrage                                                                          |
| Sauvegardes          | Restauration instantanée de Neon dans sa fenêtre d'historique, plus un `pg_dump` quotidien chiffré vers un stockage externe, gardé 30 jours ; restauration testée chaque mois sur une branche Neon |
| Surveillance         | Sentry (web et API), sonde sur `/api/health`, alerte si la sauvegarde échoue                                                                                                                       |
| Journaux             | Pino en JSON, conservés 14 jours                                                                                                                                                                   |

**Base de données sur Neon**

La base n'est plus un conteneur sur le VPS : c'est un PostgreSQL géré par [Neon](https://neon.com/docs/introduction/regions). Neon s'occupe des mises à jour, du stockage et de la restauration ; le VPS ne fait tourner que `web`, `api` et `proxy`.

| Point        | Réglage                                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Région       | `aws-eu-central-1` (Frankfurt), ou `aws-eu-west-2` (Londres) ; le VPS doit être dans la même région pour limiter la latence. La région ne peut plus changer après la création du projet                                          |
| Connexions   | Deux URL : `DATABASE_URL` poolée (hôte en `-pooler`, PgBouncer en mode transaction) pour l'application, `DIRECT_URL` directe pour `prisma migrate`, qui ne passe pas par le pool. Dans `schema.prisma` : `url` + `directUrl`     |
| Réveil       | L'offre gratuite suspend la base après 5 minutes sans requête ; la suivante la réveille en quelques centaines de millisecondes. On ajoute `connect_timeout=15` à l'URL. L'offre Launch permet de désactiver cette mise en veille |
| Branches     | `main` = production, `staging` = recette, une branche `dev` pour le développement. Une branche est une copie instantanée de la base, utile pour tester une migration sur de vraies données                                       |
| Restauration | Fenêtre d'historique de 6 heures en offre gratuite, jusqu'à 7 jours en offre Launch : c'est pourquoi le `pg_dump` quotidien externe est gardé                                                                                    |
| Tests        | Les tests e2e de l'intégration continue gardent un PostgreSQL Docker local : rapides, sans réseau, sans consommer le quota Neon                                                                                                  |

Recommandation : offre gratuite pendant le développement, offre Launch pour la boutique pilote et la production (mise en veille désactivable, 7 jours d'historique).

Pour le SaaS, la même architecture tiendra : il suffira d'ajouter l'inscription des boutiques et les abonnements, puis de passer à une base gérée et à plusieurs instances. Le partage d'un seul renouvellement de jeton entre appels est alors à revoir, car il est gardé en mémoire par processus.

## 10. Stratégie de tests

Comme SmartSMS, chaque changement de logique métier arrive avec ses tests, placés à côté du fichier testé (`*.spec.ts`). L'effort porte là où une erreur coûte de l'argent au commerçant : calculs, stock, dettes et synchronisation.

| Dépôt    | Niveau              | Outil                                     | Ce qui est testé                                                                   |
| -------- | ------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------- |
| API      | Fonctions pures     | Jest                                      | Totaux, remise, monnaie, reste dû, clé EAN-13, carton × unités                     |
| API      | Services            | Jest, repository simulé                   | Règles RG et SYN : crédit sans client refusé, annulation, anomalies                |
| API      | Permissions         | Jest (`*.controller.permissions.spec.ts`) | Chaque route exige la bonne permission ; un vendeur ne voit pas le prix d'achat    |
| API      | Repositories        | Jest + PostgreSQL de test                 | Filtre `boutiqueId`, mouvements de stock, soldes                                   |
| API      | Bout en bout        | Jest + supertest (`test/*.e2e-spec.ts`)   | Vente, annulation, achat reçu, synchronisation rejouée deux fois = une seule vente |
| Web      | Schémas             | Vitest                                    | Les schémas zod acceptent les réponses réelles de l'API                            |
| Web      | Composants et hooks | Vitest + Testing Library                  | Écran de vente, paiement partagé, formulaires                                      |
| Web      | Base locale         | Vitest + fake-indexeddb                   | Transaction de vente atomique, file d'attente, reprise après erreur                |
| Web      | Parcours complets   | Playwright                                | Connexion, vente par scan, coupure réseau puis reprise                             |
| Les deux | Appareils réels     | Manuel                                    | Android d'entrée de gamme, iPhone, lecteur Bluetooth, imprimante ticket            |

Chaque critère de validation du PRD (section 11) a au moins un test Playwright. Les tests tournent dans l'intégration continue ; un test qui échoue bloque le déploiement.

## 11. Ordre de développement

L'ordre suit les 5 étapes du PRD, avec la base locale et la file d'attente posées dès l'étape 3 pour ne rien réécrire ensuite.

1. **Fondations (fait)**
   - Deux dépôts outillés, couche `common/`, schéma Prisma complet, modules `health`, `auth`, `users`, `devices`, `boutique`, AppShell web, proxy et connexion par cookies.
   - Jalon : le propriétaire se connecte et crée un vendeur.
2. **Catalogue**
   - Modules `units`, `categories`, `products` (conditionnements, EAN-13, étiquettes PDF, import).
   - Web : features `products` et `categories`, listes déroulantes avec création, liste filtrée et paginée, base Dexie et premier pull du catalogue, lecteur clavier et caméra.
   - Jalon : un produit scanné, ou son carton, est retrouvé en moins de 300 ms.
3. **Stock et approvisionnement**
   - Modules `stock` (mouvements, sorties, corrections, annulation, valeur, à commander), `inventories`, `suppliers`, `purchases` (réceptions partielles, frais, coût de revient).
   - Web : features `stock`, `inventories`, `suppliers`, `purchases`.
   - Jalon : un achat de 10 cartons reçu en deux fois donne le bon stock, le bon coût de revient et la bonne valeur ; un inventaire validé ajuste le stock.
4. **Ventes et crédit**
   - Modules `sales`, `customers`, `anomalies` ; service de vente partagé entre `POST /sales` et la synchronisation ; vente au conditionnement.
   - Web : features `sales` (vente qui écrit dans Dexie et la file d'attente), reçu avec QR code, ventes du jour, historique des ventes, clients, dettes, annulation.
   - Jalon : vente au carton, reçu, stock diminué de 24 pièces ; crédit suivi.
5. **Synchronisation hors ligne**
   - Module `sync` (`push`, `pull`, `sync_operations`, règles SYN-07 à SYN-15).
   - Web : `lib/offline` complet, écran Synchronisation, connexion hors ligne.
   - Jalon : 0 vente perdue ou dupliquée après une coupure.
6. **Dépenses, rapports, mise en service**
   - Modules `expenses`, `reports` (PDF et Excel), `audit-logs` ; Accueil administrateur.
   - Mise en production, test en boutique, formation.
   - Jalon : critères de validation du cahier des charges V1 réussis.

Chaque étape est découpée en tâches courtes dans `docs/roadmap.md` des deux dépôts : une tâche = une branche, une demande à Claude Code, une merge request.

## 12. Règles de code et de travail

Ces règles viennent des `coding-rules` de SmartSMS. Elles sont vérifiées par les outils (TypeScript, ESLint, Husky, intégration continue), pas laissées à la bonne volonté : sur un projet mené seul et vite, avec ou sans assistant IA, c'est ce qui garde le code solide.

**Typage strict, sans exception**

- `tsconfig` : `strict`, `noImplicitAny`, `strictNullChecks`, `noUncheckedIndexedAccess` (plus `exactOptionalPropertyTypes` côté API).
- `any` interdit sous toute forme (`as any`, `@ts-ignore` non justifié). Assertion `foo!.bar` interdite. Ces règles ESLint sont en erreur, pas en avertissement.

**Taille des fichiers**

- 400 lignes maximum par fichier, hors commentaires (`max-lines`), profondeur d'imbrication 4. Côté API aussi : 80 lignes par fonction et complexité 15.
- Un fichier qui dépasse se découpe ; on ne relève pas le seuil.

**API**

- Un service n'injecte jamais `PrismaService` : il passe par son repository.
- Journaux par le logger Pino injecté, jamais `console.log`.
- Un DTO naît avec ses décorateurs Swagger ; une erreur sur laquelle l'interface doit agir porte un `ErrorCode`.
- Une migration qui ajoute une contrainte (unique, `NOT NULL`) nettoie dans le même fichier les données qui la violent, et peut être rejouée sans risque.

**Web**

- Pas d'import d'une feature vers une autre ; pas d'appel réseau hors du client HTTP ; pas de clé de cache écrite à la main.
- Versions des dépendances épinglées sans `^`, uniquement `pnpm`.
- L'interface cache ce que le rôle ne permet pas, mais seul le serveur décide.

**Git et documentation**

- Branche `develop` d'intégration, `main` pour la production. Chaque tâche sur une branche `feature/*` créée depuis `develop`, fusionnée par merge request avec intégration continue verte.
- Hook `pre-commit` : lint-staged + `tsc --noEmit`. Jamais `--no-verify`.
- Chaque dépôt a un dossier `docs/` (`architecture.md`, `coding-rules.md`, `error-codes.md`) et un `CLAUDE.md` qui résume ces règles pour les assistants IA.
- Chaque décision structurante est notée dans un ADR (`docs/adr/`). Premiers ADR : 0001 deux dépôts et contrat OpenAPI, 0002 pattern repository, 0003 jetons en cookie via le proxy, 0004 stock calculé par mouvements, 0005 hors ligne par file d'attente idempotente, 0006 isolation par `boutique_id`.

**Travailler avec Claude Code**

- Le code est écrit avec Claude Code, lancé dans le dossier de chaque dépôt. Il lit `CLAUDE.md` à chaque session : c'est là que vivent les règles, les commandes et les liens vers `docs/`.
- Les références fonctionnelles sont copiées dans `docs/` : `cahier-des-charges-v1.md`, `prd.md`, et dans le web `docs/design/` (les designs de référence Boutik v18 clair et sombre, v19 tablette et ordinateur, à ouvrir dans un navigateur).
- Une tâche à la fois, prise dans `docs/roadmap.md`. La commande `/tache <numéro>` (dans `.claude/commands/`) donne à Claude Code la marche à suivre : lire la tâche, proposer un plan, coder, tester, mettre à jour la doc, cocher la tâche.
- Après chaque tâche : relire le diff, lancer `npm run check` (API) ou `pnpm check` (web), puis commit. Ne jamais fusionner une tâche dont les tests échouent.
- Toute nouvelle décision structurante passe par un ADR. ADR 0007 : unité de base et conditionnements ; 0008 : réceptions partielles et coût de revient.
