---
description: Réaliser une tâche de docs/roadmap.md (partie API)
argument-hint: <id de la tâche, ex. S-08>
---

Tu réalises la tâche **$ARGUMENTS** de `docs/roadmap.md`, **partie API seulement**.

1. **Lire** : la tâche dans `docs/roadmap.md` ; les stories et règles qu'elle cite dans `docs/reference/prd.md` ; `docs/coding-rules.md` ; le module modèle `src/modules/users/` ; les calculs déjà prêts qu'elle cite (`packaging.ts`, `stock-rules.ts`, `cost-allocation.ts`, `reception-status.ts`, `sale-totals.ts`).
2. **Vérifier** que la branche courante est `feature/$ARGUMENTS-…`. Sinon, proposer `git switch -c feature/$ARGUMENTS-<mot>` depuis `develop` et attendre mon accord.
3. **Proposer un plan court** : fichiers créés ou modifiés, routes, codes d'erreur, tests. Attendre mon accord avant d'écrire du code.
4. **Coder** module par module : repository (port + adapter Prisma, filtre `boutiqueId`), service, DTO avec Swagger, controller avec `@RequirePermission`. Toute écriture dans `stock_movements` passe par le `StockLedger`.
5. **Tester** : tests unitaires du service (repository simulé), et un test e2e si la tâche touche au stock ou à l'argent. Puis `npm run check`.
6. **Documenter** : `docs/error-codes.md` pour tout nouveau code, ADR si une décision structurante est prise, `npm run openapi:export` si une route change.
7. **Finir** : cocher la tâche dans `docs/roadmap.md`, me montrer le résumé des changements et me proposer un message de commit. Ne pas committer sans mon accord.

Si une règle du PRD est ambiguë ou contredit le design, s'arrêter et me poser la question au lieu de deviner.
