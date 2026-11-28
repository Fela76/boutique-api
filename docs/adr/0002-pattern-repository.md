# 0002 — Pattern repository (port / adapter)

**Statut** : accepté, 23/11/2026. Repris de l'ADR-0003 de SmartSMS.

## Décision

Chaque module déclare une interface (`I<Domaine>Repository`) et un jeton `Symbol`. L'implémentation Prisma est la seule classe du module qui injecte `PrismaService`. Le service métier dépend de l'interface.

## Conséquences

- Les règles métier se testent avec un faux repository en mémoire, sans base.
- Le filtre `boutiqueId` est vérifié par ESLint dans les seuls fichiers `*.repository.ts`.
- Un peu plus de fichiers par module ; c'est le prix d'un code testable.
