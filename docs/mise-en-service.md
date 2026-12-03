# Mise en service de Boutik

Guide pour mettre l'application en ligne, une seule fois, puis la garder en vie. Rien de ce qui suit n'a encore été fait : chaque étape « en ligne » demande l'accord du commerçant.

## 1. Ce qu'il faut avoir

- Un petit serveur (VPS) avec Docker et Docker Compose.
- Une base PostgreSQL sur **Neon** (deux adresses : _poolée_ pour l'API, _directe_ pour les migrations et les sauvegardes).
- Un nom de domaine qui pointe vers le serveur.
- Les deux dépôts (`boutique-api`, `boutique-web`) construits en images Docker.

## 2. Réglages (fichiers `.env`, jamais envoyés dans Git)

API (`boutique-api/.env`, modèle : `.env.example`) :

| Variable                | Rôle                                                           |
| ----------------------- | -------------------------------------------------------------- |
| `NODE_ENV=production`   | mode production                                                |
| `DATABASE_URL`          | adresse **poolée** Neon (contient `-pooler`)                   |
| `DIRECT_URL`            | adresse **directe** Neon (sans `-pooler`), pour les migrations |
| `JWT_ACCESS_SECRET`     | longue phrase au hasard (32 caractères ou plus)                |
| `WEB_ORIGIN`            | `https://` + le domaine                                        |
| `SWAGGER_ENABLED=false` | cacher la documentation technique                              |

Web (`boutique-web/.env.local`) : `BACKEND_URL=http://api:3000`.

## 3. Première mise en ligne

1. `docker network create boutique`
2. Construire et lancer l'API : `docker compose -f docker-compose.deploy.yml up -d`. Le conteneur applique tout seul les migrations (`prisma migrate deploy`) au démarrage : c'est ainsi que la base Neon reçoit ses tables.
3. Créer le premier compte administrateur avec le seed (une seule fois), en renseignant `SEED_ADMIN_IDENTIFIANT`, `SEED_BOUTIQUE_NOM` et les autres variables `SEED_*` du `.env.example`. L'administrateur change son mot de passe à la première connexion.
4. Dans `boutique-web/Caddyfile`, remplacer `app.example.com` par le vrai domaine, puis `docker compose -f docker-compose.deploy.yml up -d`. Caddy obtient le certificat HTTPS tout seul.
5. Vérifier : `https://<domaine>/api/health` répond « ok » ; la page de connexion s'ouvre ; un téléphone propose « Ajouter à l'écran d'accueil ».

## 4. Sauvegardes (tous les jours)

Commande (sur le serveur ou une machine de confiance, avec `pg_dump` installé) :

```
BACKUP_PASSPHRASE="phrase secrète d'au moins 12 caractères" \
BACKUP_DATABASE_URL="<adresse DIRECTE Neon>" \
npm run sauvegarder -- --dossier /var/sauvegardes-boutik --conserver 30
```

- Le fichier est chiffré (`boutique-AAAA-MM-JJT….dump.enc`) ; il faut **la phrase secrète** pour le relire. Gardez-la dans un coffre, pas sur le serveur seul : sans elle, la sauvegarde est perdue.
- On garde 30 jours (jamais moins de 3 fichiers).
- Code de sortie différent de 0 = sauvegarde ratée : à surveiller.
- Planification (cron, tous les jours à 2 h) : `0 2 * * * cd /opt/boutique-api && npm run sauvegarder -- --dossier /var/sauvegardes-boutik >> /var/log/boutik-sauvegarde.log 2>&1`
- Copiez de temps en temps le dossier sur un disque ou un cloud **hors du serveur**.

## 5. Test de restauration (une fois par mois)

Une sauvegarde jamais testée n'est pas une sauvegarde. Chaque mois, dans une base **vide de test** (jamais la vraie) :

```
BACKUP_PASSPHRASE="…" npm run restaurer -- --fichier <sauvegarde.dump.enc> --vers <adresse base de test>
```

Le script refuse d'écraser une base qui contient déjà des données, sauf avec `--ecraser`. Vérifier ensuite que la boutique et les produits sont là, puis supprimer la base de test.

## 6. Mises à jour de l'application

1. Reconstruire l'image, relancer `docker compose up -d`. Les migrations passent seules.
2. Les téléphones voient « Une nouvelle version est prête » : ils se mettent à jour seulement quand plus aucune vente n'attend d'être envoyée.
3. Faire une sauvegarde juste avant toute mise à jour avec migration.

## 7. En cas de problème

| Symptôme                          | À faire                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `/api/health` ne répond pas       | `docker compose logs api` ; vérifier `DATABASE_URL`                               |
| Les ventes restent « en attente » | vérifier le réseau du téléphone, puis l'écran Synchronisation                     |
| Base abîmée                       | restaurer la dernière sauvegarde dans une base neuve, puis changer `DATABASE_URL` |
