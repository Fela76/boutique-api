# boutique-api

API NestJS de l'application de gestion de boutique (V1). Elle est appelée uniquement par le proxy Next.js de `boutique-web` ; elle n'est pas exposée sur Internet.

- PRD et architecture : documents du projet (liens dans `docs/architecture.md`).
- Règles de code : `docs/coding-rules.md` — **à lire avant toute modification**.
- Codes d'erreur pour le web : `docs/error-codes.md`.
- Décisions : `docs/adr/`.

## Démarrer en local

Prérequis : Node.js 24 (`nvm use`), Docker.

```bash
npm install                                  # installe aussi le hook Git (Husky)
cp .env.example .env                         # puis remplir les valeurs
docker compose -f docker-compose.dev.yml up -d   # PostgreSQL local
npx prisma migrate dev --create-only --name init  # puis voir ci-dessous
npx prisma migrate dev                       # crée la base
npm run seed                                 # boutique, unités, catégories de dépenses, premier admin
npm run start:dev                            # http://localhost:3010/api/docs
```

Pour travailler sur la branche `dev` de Neon plutôt qu'en local, mettre ses deux URL (poolée et directe) dans `DATABASE_URL` et `DIRECT_URL`.

### Première migration : contraintes ajoutées à la main

Prisma ne sait pas déclarer les index partiels ni les contraintes CHECK. Créer la migration avec `npx prisma migrate dev --create-only --name init`, copier le contenu de `prisma/sql/contraintes-manuelles.sql` à la fin du fichier SQL créé, puis `npx prisma migrate dev`. Commitez le dossier `prisma/migrations/` : l'intégration continue en a besoin pour les tests e2e. La séquence `change_seq` du pull viendra à l'étape 5 (tâche O-02).

## Commandes

| Commande                 | Rôle                                                                         |
| ------------------------ | ---------------------------------------------------------------------------- |
| `npm run check`          | Types, lint et tests unitaires : à lancer avant chaque commit                |
| `npm run start:dev`      | API en mode développement                                                    |
| `npm run typecheck`      | Vérification des types                                                       |
| `npm run lint`           | Tests des règles ESLint du projet, puis lint                                 |
| `npm test`               | Tests unitaires (Jest)                                                       |
| `npm run test:e2e`       | Tests de bout en bout sur PostgreSQL local                                   |
| `npm run openapi:export` | Écrit `openapi.json` pour le web                                             |
| `npm run seed`           | Crée la boutique, ses unités, ses catégories de dépenses et le premier admin |

## Neon

- `DATABASE_URL` : URL **poolée** (hôte en `-pooler`), utilisée par l'application.
- `DIRECT_URL` : URL **directe**, utilisée par `prisma migrate`.
- Ajouter `connect_timeout=15` aux deux : la base gratuite se met en veille après 5 minutes.
- Branches : `main` (production), `staging`, `dev`.

## Coder avec Claude Code

Le projet est prêt pour [Claude Code](https://docs.claude.com/en/docs/claude-code/overview). Dans le dossier du dépôt :

```bash
claude                 # Claude Code lit CLAUDE.md automatiquement
/etat                  # où en est le projet, quelle est la prochaine tâche
/tache F-01            # réalise une tâche de docs/roadmap.md, étape par étape
/verifier              # types, lint, tests et build avant un commit
```

Une tâche = une branche `feature/<id>-…`, une session, une merge request. Claude Code propose un plan et attend votre accord avant de coder ; il demande aussi avant une migration, une installation ou un commit (`.claude/settings.json`). Relisez toujours le diff avant de valider.

## État

Étape 1 faite : couche `common/`, schéma Prisma complet (29 tables, conditionnements, réceptions, inventaires), modules `health`, `auth`, `users`, `devices`, `boutique`. Les autres modules sont des coquilles qui indiquent leur tâche dans `docs/roadmap.md`. Calculs métier déjà prêts et testés : `ean13.ts`, `packaging.ts`, `stock-rules.ts`, `cost-allocation.ts`, `reception-status.ts`, `sale-totals.ts`.
