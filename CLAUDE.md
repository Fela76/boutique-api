# CLAUDE.md — boutique-api

API NestJS de **Boutik**, application de gestion d'une boutique générale en Guinée (GNF, hors ligne, codes-barres). Le web est dans le dépôt voisin `boutique-web`. Règles reprises de SmartSMS : elles ne sont pas des suggestions.

## Commandes

| But                                    | Commande                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------- |
| Tout vérifier (types, lint, tests)     | `npm run check`                                                             |
| Lancer en développement                | `npm run start:dev` (port 3010, Swagger sur `/api/docs`)                    |
| Tests e2e (PostgreSQL local Docker)    | `docker compose -f docker-compose.dev.yml up -d` puis `npm run test:e2e`    |
| Après un changement de `schema.prisma` | `npx prisma format && npx prisma generate`, puis migration (demander avant) |
| Contrat pour le web                    | `npm run openapi:export` → copier `openapi.json` dans `boutique-web`        |

Commandes Claude Code du projet : `/tache <id>` (réaliser une tâche), `/verifier`, `/etat`.

## Où trouver quoi

- **Quoi faire, dans quel ordre** : `docs/roadmap.md`. Une session = une tâche.
- **Ce que veut le commerçant** : `docs/reference/cahier-des-charges-v1.md` ; stories et règles RG-xx : `docs/reference/prd.md` ; architecture complète : `docs/reference/architecture-v1.md`.
- **Règles de saisie** : `docs/reference/regles-saisie.md` (une règle par type de champ ; exemples communs dans `regles-saisie.exemples.json`).
- **Règles de code** : `docs/coding-rules.md` ; décisions : `docs/adr/` (0004 stock par mouvements, 0007 conditionnements, 0008 réceptions et coût de revient).
- **Module modèle** à imiter : `src/modules/users/` (controller, service, dto/, repositories/ port + adapter, tests).
- **Calculs métier déjà écrits et testés** (à réutiliser, pas à réécrire) :
  - `products/ean13.ts` — codes internes ; `products/packaging.ts` — carton ↔ unité de base ;
  - `stock/stock-rules.ts` — motifs, états, écart d'inventaire, à commander ;
  - `purchases/cost-allocation.ts` — frais répartis, coût de revient ; `purchases/reception-status.ts` ;
  - `sales/sale-totals.ts` — total, monnaie, reste dû.
    Les copies côté web (`boutique-web/src/lib/domain/`) doivent rester identiques.

## Le métier en 6 lignes

1. Le stock est la **somme des mouvements**, jamais écrit à la main ; seul le `StockLedger` écrit dans `stock_movements` (ADR 0004).
2. Le stock est en **unité de base** ; un carton de 24 n'est qu'un multiplicateur (ADR 0007).
3. Le stock n'augmente qu'à la **réception**, de la quantité reçue ; les frais entrent dans le **coût de revient** (ADR 0008).
4. **Rien ne s'efface qui a un historique** : une vente s'annule, un mouvement s'annule par un mouvement inverse. Seule exception, voulue : l'administrateur (`records.delete`) supprime une fiche (produit, client, fournisseur, catégorie, dépense, compte) qui n'a aucun historique ; sinon l'API répond `CANNOT_DELETE_HAS_HISTORY` et on désactive.
5. Le **fournisseur est facultatif** partout. Les **motifs** sont neutres (produit manquant, pas « vol »).
6. Montants en **GNF entiers** (`BigInt`), quantités `Decimal(12,3)`.

## Avant toute modification

1. Vérifier l'état réel du code : la plupart des modules sont encore des coquilles (leur commentaire dit quelle tâche les remplit).
2. Ne jamais lire ni citer le contenu de `.env`.
3. Une migration, un `npm install` ou un commit : demander d'abord.

## Règles non négociables

- **`any` interdit** sous toute forme ; pas de `foo!.bar` ; pas de `as unknown as T` hors tests.
- Un service n'injecte jamais `PrismaService` : il passe par son repository (port + adapter).
- Toute requête d'un repository filtre par `boutiqueId` (règle ESLint `boutique/require-boutique-id-filter`). Une exception se justifie par `// eslint-disable-next-line … -- <raison>`.
- Une route renvoie un DTO de réponse explicite, jamais un modèle Prisma brut. Les coûts n'apparaissent qu'avec `products.read-cost`.
- Chaque route porte `@RequirePermission(...)` avec une clé de `common/access/permission-catalog.ts`.
- Chaque DTO naît avec ses décorateurs Swagger et sa validation `class-validator`, **pris dans `src/common/validation/`** : jamais de règle de saisie écrite à la main dans un DTO (ADR 0012).
- Une erreur sur laquelle le web doit agir porte un `ErrorCode` (`common/errors/error-code.ts`) et figure dans `docs/error-codes.md`.
- Journaux par Pino, jamais `console.log`.
- 400 lignes maximum par fichier ; découper plutôt que relever le seuil.
- Toute logique métier arrive avec ses tests ; tout ce qui touche au stock ou à l'argent a un test e2e.
- Jamais `git commit --no-verify`, jamais de push forcé. Flux des branches : on part de `develop` mis à jour depuis GitHub (`git fetch`, puis `git merge --ff-only origin/develop`), on travaille sur une branche `feature/*` locale, rien n'est poussé avant le feu vert de l'utilisateur après ses tests ; alors la branche est fusionnée dans `develop`, et `develop` est poussé. `develop` est la branche de test principale. `main` ne reçoit que `develop`, avec l'accord explicite de l'utilisateur ; Render publie depuis `main`. Jamais de push direct d'un travail sur `main`.
