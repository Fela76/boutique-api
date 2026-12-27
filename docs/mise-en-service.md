# Mise en service de Boutik

Guide pour mettre l'application en ligne, une seule fois, puis la garder en vie. Rien de ce qui suit n'a encore été fait : chaque étape « en ligne » demande l'accord du commerçant.

## 1. Ce qu'il faut avoir

- Un petit serveur (VPS) avec Docker et Docker Compose.
- Une base PostgreSQL sur **Neon** (deux adresses : _poolée_ pour l'API, _directe_ pour les migrations et les sauvegardes).
- Un nom de domaine qui pointe vers le serveur.
- Les deux dépôts (`boutique-api`, `boutique-web`) construits en images Docker.

## 2. Réglages (fichiers `.env`, jamais envoyés dans Git)

API (`boutique-api/.env`, modèle : `.env.example`) :

| Variable                | Rôle                                                                       |
| ----------------------- | -------------------------------------------------------------------------- |
| `NODE_ENV=production`   | mode production                                                            |
| `DATABASE_URL`          | adresse **poolée** Neon (contient `-pooler`)                               |
| `DIRECT_URL`            | adresse **directe** Neon (sans `-pooler`), pour les migrations             |
| `JWT_ACCESS_SECRET`     | longue phrase au hasard (32 caractères ou plus)                            |
| `WEB_ORIGIN`            | `https://` + le domaine                                                    |
| `SWAGGER_ENABLED=false` | cacher la documentation technique                                          |
| `MAIL_PROVIDER`         | `brevo` pour envoyer de vrais e-mails ; `console` sinon (défaut)           |
| `BREVO_API_KEY`         | clé API Brevo (obligatoire avec `brevo`)                                   |
| `MAIL_FROM_EMAIL`       | adresse d'expédition vérifiée chez Brevo (obligatoire avec `brevo`)        |
| `MAIL_FROM_NAME`        | nom affiché (défaut « Boutik »)                                            |
| `WEB_URL`               | adresse publique du site, pour les liens des e-mails (vide : `WEB_ORIGIN`) |

Web (`boutique-web/.env.local`) : `BACKEND_URL=http://api:3000`.

## 3. Première mise en ligne

1. `docker network create boutique`
2. Construire et lancer l'API : `docker compose -f docker-compose.deploy.yml up -d`. Le conteneur applique tout seul les migrations (`prisma migrate deploy`) au démarrage : c'est ainsi que la base Neon reçoit ses tables.
3. Créer le premier compte administrateur avec le seed (une seule fois), en renseignant `SEED_ADMIN_IDENTIFIANT`, `SEED_BOUTIQUE_NOM` et les autres variables `SEED_*` du `.env.example`. **Pour le client (électronique et électroménager) : `SEED_PROFIL=ELECTRONIQUE`** ; sans valeur, c’est `GENERAL` (alimentation générale). Le profil choisit les unités, catégories de produits et de dépenses de départ et le seuil d’alerte proposé (2) ; il active aussi les suggestions de noms de l’ajout rapide (ADR 0013). L'administrateur change son mot de passe à la première connexion.
4. Dans `boutique-web/Caddyfile`, remplacer `app.example.com` par le vrai domaine, puis `docker compose -f docker-compose.deploy.yml up -d`. Caddy obtient le certificat HTTPS tout seul.
5. Vérifier : `https://<domaine>/api/health` répond « ok » ; la page de connexion s'ouvre ; un téléphone propose « Ajouter à l'écran d'accueil ».

## 3 bis. Livrer un client

Un client = **un déploiement à lui** : son VPS (ou son dossier Docker), sa base Neon, son domaine, ses réglages `.env`. Les clients ne partagent jamais une base.

Ce qui change d'un client à l'autre se joue en une seule fois, à la création de la boutique par le seed (étape 3 ci-dessus). Le reste (installation, HTTPS, sauvegardes, mises à jour) est identique.

|                                                     | Boutique générale                  | Électronique et électroménager                                               |
| --------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------- |
| `SEED_PROFIL`                                       | `GENERAL` (ou rien)                | `ELECTRONIQUE`                                                               |
| Unités de départ                                    | kg, litre, bouteille, carton…      | pièce, paire, lot, boîte, paquet, carton, mètre, rouleau, kit, set, douzaine |
| Catégories de produits                              | alimentation, boissons, entretien… | 15 catégories électronique et accessoires                                    |
| Seuil d'alerte proposé                              | 0                                  | 2                                                                            |
| Suggestions de noms (ajout rapide, nouveau produit) | non                                | oui                                                                          |

Pour chaque client :

1. Base Neon neuve (deux adresses : poolée et directe).
2. `.env` de l'API : `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET` (**un secret différent par client**), `WEB_ORIGIN`.
3. Lancer l'API : les tables se créent (`prisma migrate deploy`).
4. Lancer le seed **une seule fois**, avec `SEED_PROFIL`, `SEED_BOUTIQUE_NOM`, `SEED_ADMIN_NOM`, `SEED_ADMIN_IDENTIFIANT` et `SEED_ADMIN_MOT_DE_PASSE` (mot de passe provisoire).
5. Vérifier : la connexion marche, le patron change son mot de passe, les **catégories et les unités** correspondent au métier du client.

À savoir :

- Le profil ne se change pas dans l'application et ne se corrige pas par une simple modification en base : les listes de départ ne suivraient pas. Une erreur de profil se répare en refaisant une base neuve, tant qu'elle est vide.
- Une mise à jour de l'application est la même pour tous les profils ; elle ne touche pas aux catégories ni aux unités du client.

## 3 ter. E-mails de récupération du mot de passe (Brevo)

Le patron qui oublie son mot de passe reçoit un lien par e-mail (ADR 0014). Sans configuration, `MAIL_PROVIDER=console` : **aucun e-mail ne part** ; le code ou le lien est écrit dans les journaux de l'API (utile seulement pour essayer). Pour de vrais e-mails :

1. **Créer un compte Brevo** (brevo.com, offre gratuite : environ 300 e-mails par jour, largement assez).
2. **Vérifier l'expéditeur** : Brevo > Expéditeurs, domaines et IP dédiées > Ajouter un expéditeur. Brevo envoie un e-mail de confirmation à cette adresse ; cliquez sur le lien.
3. **Créer la clé API** : Brevo > SMTP et API > Clés API > Générer une clé. Copiez-la tout de suite (elle ne s'affiche qu'une fois) et ne l'envoyez à personne.
4. **Sur l'API** (Render en développement, `.env` sur le VPS du client), ajouter :

   | Variable          | Valeur                                                                                     |
   | ----------------- | ------------------------------------------------------------------------------------------ |
   | `MAIL_PROVIDER`   | `brevo`                                                                                    |
   | `BREVO_API_KEY`   | la clé de l'étape 3                                                                        |
   | `MAIL_FROM_EMAIL` | l'adresse vérifiée à l'étape 2                                                             |
   | `MAIL_FROM_NAME`  | le nom de la boutique (facultatif)                                                         |
   | `WEB_URL`         | l'adresse du site web (Vercel aujourd'hui, le vrai domaine à la livraison), sans `/` final |

   Le site web (Vercel) **n'a aucune variable à ajouter** : c'est l'API qui écrit les liens.

5. Redémarrer l'API : sans clé ou sans expéditeur, elle **refuse de démarrer** avec un message qui nomme la variable manquante.
6. Essayer : Réglages > Mon profil > « E-mail de récupération » ; le code arrive par e-mail ; puis « Mot de passe oublié ? » sur l'écran de connexion.

**Avant la livraison d'un client : un nom de domaine à lui, avec SPF, DKIM et DMARC.** Sans domaine vérifié, les e-mails partent d'une adresse « gratuite » et risquent d'arriver **dans les spams**, voire d'être refusés. Brevo > Expéditeurs, domaines > Domaines : il affiche les trois lignes DNS à copier chez le vendeur du nom de domaine. Tant que ce n'est pas fait, dites au patron de regarder dans les spams.

À savoir sur la version de développement : Render (offre gratuite) s'endort ; la première demande peut mettre une minute, l'écran affiche « Envoi en cours… » pendant ce temps. Sur Vercel et Render, l'API voit l'adresse du serveur web et non celle du visiteur : la limite de 10 demandes par heure est partagée entre tous les visiteurs. Sur le VPS du client (Caddy devant l'API), elle redevient par visiteur.

Le lien de réinitialisation est de la forme `WEB_URL/reinitialiser-mot-de-passe#jeton=…` : le jeton est après le « # » et n'arrive donc jamais dans les journaux du serveur web ni de Vercel.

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

| Symptôme                          | À faire                                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health` ne répond pas       | `docker compose logs api` ; vérifier `DATABASE_URL`                                                                                   |
| Les ventes restent « en attente » | vérifier le réseau du téléphone, puis l'écran Synchronisation                                                                         |
| Base abîmée                       | restaurer la dernière sauvegarde dans une base neuve, puis changer `DATABASE_URL`                                                     |
| Le patron ne reçoit pas l'e-mail  | regarder les spams ; `MAIL_PROVIDER=brevo` ? expéditeur vérifié chez Brevo ? `docker compose logs api` (erreur d'envoi, sans le lien) |
