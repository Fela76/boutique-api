# Règles de code — boutique-api

Consolidées depuis les `coding-rules` de SmartSMS. Elles sont vérifiées par les outils (TypeScript, ESLint, Husky, intégration continue).

## Typage strict

- `tsconfig.json` : `strict`, `noImplicitAny`, `strictNullChecks`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
- `any` interdit ; assertion non nulle (`!`) interdite ; double-cast `as unknown as T` interdit hors tests. Ces règles ESLint sont en erreur.
- Avec `exactOptionalPropertyTypes`, on ne passe pas `undefined` à une propriété facultative : construire l'objet avec `...(x !== undefined ? { x } : {})` (voir `users.service.ts`).

## Architecture d'un module

```
src/modules/<domaine>/
├── <domaine>.module.ts
├── <domaine>.controller.ts           routes, @RequirePermission, Swagger
├── <domaine>.service.ts              règles métier
├── dto/                              entrées (class-validator) et réponses
└── repositories/
    ├── <domaine>-repository.interface.ts   port + jeton Symbol
    └── prisma-<domaine>.repository.ts      seule classe qui touche Prisma
```

- Le service dépend de l'interface, injectée par son jeton (`@Inject(USERS_REPOSITORY)`).
- L'utilisateur courant vient de `@CurrentUser()` ; un service ne le recharge pas depuis la base.
- La synchronisation appellera les mêmes services que les routes HTTP.

## Données

- Toute requête d'un repository filtre par `boutiqueId`. Une écriture se fait avec `updateMany({ where: { id, boutiqueId, … } })`, jamais `update({ where: { id } })` seul.
- Écritures sensibles conditionnées sur l'état : annulation avec `statut: 'VALIDEE'` dans `where` ; 0 ligne = action déjà faite.
- Montants en `BigInt` (GNF) ; quantités en `Decimal`.
- Une migration qui ajoute une contrainte nettoie d'abord, dans le même fichier, les données qui la violent ; elle doit pouvoir être rejouée.

## HTTP

- Réponses enveloppées par `ResponseInterceptor` ; erreurs par `AllExceptionsFilter`. Ne pas inventer d'autre format.
- Listes : `PaginationQueryDto` + `PaginatedResult`.
- Chemins en anglais, pluriel, kebab-case ; verbe selon le sens REST.

## Taille

- 400 lignes par fichier, 80 par fonction, profondeur 4, complexité 15 (avertissements). On découpe ; on ne relève pas le seuil.

## Tests

- Fonctions pures et services : tests unitaires à côté du fichier (`*.spec.ts`), repository simulé ou faux repository en mémoire (voir `auth.service.spec.ts`).
- Chaque contrôleur : un test de permissions (`*.controller.permissions.spec.ts`).
- Parcours complets : `test/*.e2e-spec.ts` sur PostgreSQL local, jamais sur Neon.

## Git

- `develop` : intégration ; `main` : production. Branche `feature/<sujet>` depuis `develop`, merge request avec intégration continue verte.
- Hook `pre-commit` : lint-staged + `tsc --noEmit`. Jamais `--no-verify`.
- Chaque décision structurante : un ADR dans `docs/adr/`.
