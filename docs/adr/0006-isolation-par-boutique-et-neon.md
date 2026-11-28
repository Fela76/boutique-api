# 0006 — Isolation par `boutique_id` et base Neon

**Statut** : accepté, 23/11/2026 (PRD : RG-20).

## Décision

- Toute table métier porte `boutique_id` dès la V1, même avec une seule boutique, pour passer au SaaS sans migration de données.
- La boutique vient du jeton (`AuthenticatedUser.boutiqueId`), jamais d'un paramètre de requête.
- Une règle ESLint (`boutique/require-boutique-id-filter`) vérifie le filtre dans les repositories.
- La base est un PostgreSQL géré par Neon : URL poolée pour l'application, URL directe pour les migrations, région Frankfurt ou Londres, branches `main` / `staging` / `dev`.

## Conséquences

- Aucune base à administrer sur le VPS.
- Restauration instantanée limitée à la fenêtre d'historique de l'offre (6 h gratuite, 7 jours Launch) : un `pg_dump` quotidien externe est gardé.
- Les tests e2e tournent sur PostgreSQL local, pas sur Neon.
