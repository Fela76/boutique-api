# 0003 — Jetons en cookie `httpOnly` via le proxy Next.js

**Statut** : accepté, 23/11/2026. Repris de l'ADR-0005 (frontend) et 0018 (backend) de SmartSMS.

## Décision

- L'API renvoie les jetons dans le corps de `POST /auth/login` et `POST /auth/refresh`. Seul le proxy Next.js lit cette réponse ; il range les jetons dans des cookies `httpOnly` et ne transmet au navigateur que l'utilisateur.
- Jeton d'accès JWT de 15 minutes ; jeton de renouvellement de 30 jours, haché en base, changé à chaque usage. Un ancien jeton qui revient révoque la session.
- L'API n'est pas exposée sur Internet : seul le conteneur Next.js la joint.

## Conséquences

- Un script injecté dans la page ne peut pas voler de jeton.
- Next.js doit tourner en serveur Node, pas en fichiers statiques.
- Hors ligne, la connexion utilise une empreinte locale du mot de passe (voir 0005).
