# Architecture — boutique-api

Document de référence complet : « Architecture technique — Application de gestion de boutique (V1) » (document du projet). Ce fichier résume l'état réel du dépôt.

## Place dans le système

```
Navigateur (PWA) ──► boutique-web (Next.js, proxy /api) ──► boutique-api (NestJS) ──► PostgreSQL (Neon)
```

L'API n'est jamais appelée directement par le navigateur : le proxy Next.js ajoute l'en-tête `Authorization` à partir de cookies `httpOnly`.

## Couche transversale (`src/common/`)

| Élément                      | Rôle                                                                        |
| ---------------------------- | --------------------------------------------------------------------------- |
| `ResponseInterceptor`        | `{ success: true, data, meta }` ; `PaginatedResult` → `meta` de pagination  |
| `AllExceptionsFilter`        | `{ success: false, error }` ; 5xx masquées, journalisées, envoyées à Sentry |
| `AppException` + `ErrorCode` | Erreurs métier avec code stable                                             |
| `JwtAuthGuard` (global)      | Jeton exigé partout, sauf `@Public()`                                       |
| `PermissionGuard` (global)   | `@RequirePermission(x)` ; mot de passe provisoire bloquant                  |
| `permission-catalog.ts`      | Permissions et rôles (ADMIN, VENDEUR)                                       |
| `ThrottlerGuard` (global)    | 100 requêtes / minute ; 5 / minute sur la connexion                         |
| `config/env.validation.ts`   | Refus de démarrer si une variable manque                                    |

## Authentification

- `POST /auth/login` → jeton d'accès JWT (15 min) + jeton de renouvellement `<sessionId>.<secret>` (30 jours), haché en base (`user_sessions`).
- `POST /auth/refresh` → rotation ; un ancien jeton qui revient révoque la session.
- 5 échecs de connexion → compte bloqué 10 minutes.
- Mot de passe provisoire (création, réinitialisation) → `MUST_CHANGE_PASSWORD` sur toutes les routes sauf `me`, `change-password`, `logout`.
- Le proxy Next.js garde les deux jetons dans des cookies `httpOnly` ; ils ne vont jamais dans le JavaScript de la page.

## Base de données (Neon)

- `DATABASE_URL` poolée pour l'application, `DIRECT_URL` directe pour les migrations.
- 29 tables (`prisma/schema.prisma`), `boutique_id` sur toutes les tables métier.
- Contraintes que Prisma ne sait pas déclarer : `prisma/sql/contraintes-manuelles.sql`, à coller dans la première migration.
- Unités et catégories de dépenses par défaut : `prisma/default-data.ts`.
- Stock tenu en unité de base ; un conditionnement (carton de 24) n'est qu'un multiplicateur (ADR 0007).
- Tests e2e sur PostgreSQL local (`docker-compose.dev.yml`).

## Modules

| Module                                   | État                                                                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| health, auth, users, devices, boutique   | Implémentés (étape 1)                                                                                                                           |
| units, categories, products              | Coquilles, étape 2 — catalogue (`products/ean13.ts`, `products/packaging.ts` prêts)                                                             |
| stock, inventories, suppliers, purchases | Coquilles, étape 3 — stock et approvisionnement (`stock/stock-rules.ts`, `purchases/cost-allocation.ts`, `purchases/reception-status.ts` prêts) |
| sales, customers, anomalies              | Coquilles, étape 4 — ventes (`sales/sale-totals.ts` prêt)                                                                                       |
| sync                                     | Coquille, étape 5                                                                                                                               |
| expenses, reports, audit-logs            | Coquilles, étape 6                                                                                                                              |

Le détail des tâches est dans `docs/roadmap.md`.
