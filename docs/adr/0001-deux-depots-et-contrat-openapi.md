# 0001 — Deux dépôts et contrat OpenAPI

**Statut** : accepté, 23/11/2026.

## Contexte

Le projet a une API NestJS et un frontend Next.js. Un monorepo partagerait le code, mais SmartSMS fonctionne avec deux dépôts séparés, et le web est appelé à évoluer seul (site SaaS).

## Décision

Deux dépôts, `boutique-api` et `boutique-web`. Le contrat est `openapi.json`, exporté par l'API (`npm run openapi:export`) et copié dans le web, qui en génère ses types (`pnpm api:types`).

## Conséquences

- Pas de code partagé : les calculs utilisés hors ligne (`sale-totals`) existent des deux côtés, avec les mêmes cas de test.
- Une route modifiée exige de régénérer les types du web ; un écart se voit à la compilation.
